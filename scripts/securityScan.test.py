import datetime as dt
import importlib.util
import os
import subprocess
import pathlib
import sys
import tempfile
import unittest
from unittest.mock import patch
sys.dont_write_bytecode=True
spec=importlib.util.spec_from_file_location('scan',pathlib.Path(__file__).with_name('securityScan.py'));scan=importlib.util.module_from_spec(spec);spec.loader.exec_module(scan)
class ScannerPolicy(unittest.TestCase):
    def test_exit_failure_overrides_empty_findings(self):
        self.assertEqual(scan.classify({'exitCode':2},True,[]),'ERROR')
    def test_invalid_report_overrides_success(self):
        self.assertEqual(scan.classify({'exitCode':0},False,[]),'ERROR')
    def test_findings_separate_from_failure(self):
        self.assertEqual(scan.classify({'exitCode':10},True,[{}],(0,10)),'FINDINGS')
    def test_clean(self):
        self.assertEqual(scan.classify({'exitCode':0},True,[]),'CLEAN')
    def test_timeout(self):
        with tempfile.TemporaryDirectory() as directory:
            result,_=scan.execute([sys.executable,'-c','import time;time.sleep(10)'],directory,.05)
            self.assertEqual(result['reason'],'timeout')
    def test_missing_scanner(self):
        result,_=scan.execute(['/nonexistent/security-scanner'],'.',1)
        self.assertEqual(result['status'],'ERROR')
    def test_freshness(self):
        now=dt.datetime.now(dt.timezone.utc)
        for hours,expected in [(1,True),(49,False),(-2,False)]:
            self.assertEqual(scan.fresh({'UpdatedAt':(now-dt.timedelta(hours=hours)).isoformat()},now),expected)
    def test_malformed_report_schemas(self):
        for kind in ['gitleaks','semgrep','trivy','npm']:
            for invalid in [{},[],None,{'metadata':{}}]:
                if kind=='gitleaks' and invalid==[]: continue
                with self.subTest(kind=kind,invalid=invalid):
                    with self.assertRaises(ValueError): scan.validate_report(invalid,kind)
        self.assertEqual(scan.validate_report([],'gitleaks'),[])
    def test_trivy_filesystem_schema_does_not_require_image_metadata(self):
        fixture={'SchemaVersion':2,'ArtifactType':'filesystem','Results':[]}
        self.assertEqual(scan.validate_report(fixture,'trivy'),fixture)
        with self.assertRaises(ValueError): scan.validate_report({'Results':[]},'trivy')
    def test_version_timeout_retries_with_a_bound(self):
        with patch.object(scan,'execute',side_effect=[({'status':'ERROR','reason':'timeout'},b''),({'exitCode':0},b'0.71.2\n')]) as execute:
            version,attempts=scan.tool_version('trivy',['--version'],{})
            self.assertEqual(version,'0.71.2');self.assertEqual(len(attempts),2)
            self.assertEqual(execute.call_count,2)
    def test_exhausted_version_check_stays_unavailable(self):
        with patch.object(scan,'execute',return_value=({'status':'ERROR','reason':'timeout'},b'')) as execute:
            self.assertEqual(scan.tool_version('trivy',['--version'],{})[0],'UNAVAILABLE')
            self.assertEqual(execute.call_count,2)
    def test_gitleaks_uses_private_config_and_disables_all_suppressions(self):
        with tempfile.TemporaryDirectory() as directory:
            private=pathlib.Path(directory)
            for mode in ['history','current']:
                command=scan.gitleaks_command(mode,pathlib.Path('/repo'),private)
                self.assertIn('--ignore-gitleaks-allow',command)
                self.assertEqual(pathlib.Path(command[command.index('--config')+1]).read_text(),'[extend]\nuseDefault = true\n')
                self.assertEqual(pathlib.Path(command[command.index('--gitleaks-ignore-path')+1]).read_text(),'')
                self.assertEqual('--log-opts=--all --full-history --reflog' in command,mode=='history')
    def test_current_scan_preserves_ignore_contents_without_applying_them(self):
        with tempfile.TemporaryDirectory() as directory:
            root=pathlib.Path(directory);source=root/'source';source.mkdir();private=root/'private';private.mkdir()
            (source/'.gitleaksignore').write_text('synthetic content must still be scanned')
            target,env,aliases=scan.gitleaks_source('current',source,private,{'GITLEAKS_CONFIG':'untrusted','GITLEAKS_CONFIG_TOML':'untrusted'})
            self.assertFalse((target/'.gitleaksignore').exists())
            self.assertEqual(len(aliases),1)
            name=next(iter(aliases));self.assertEqual(aliases[name],'.gitleaksignore')
            self.assertEqual((target/name).read_text(),(source/'.gitleaksignore').read_text())
            self.assertNotIn('GITLEAKS_CONFIG',env);self.assertNotIn('GITLEAKS_CONFIG_TOML',env)
    def test_git_environment_cannot_redirect_history_or_fixture(self):
        with tempfile.TemporaryDirectory() as directory:
            root=pathlib.Path(directory);repo=root/'repo';repo.mkdir();private=root/'private';private.mkdir()
            hostile=dict(os.environ,GIT_DIR='/nonexistent',GIT_WORK_TREE='/nonexistent',GIT_INDEX_FILE='/nonexistent',GIT_CONFIG_COUNT='1',GIT_CONFIG_KEY_0='core.bare',GIT_CONFIG_VALUE_0='true')
            env=scan.clean_git_env(hostile)
            subprocess.run(['git','init','-q',str(repo)],env=env,check=True)
            target,actual,_=scan.gitleaks_source('history',repo,private,hostile)
            self.assertEqual(actual['GIT_DIR'],str(repo/'.git'))
            self.assertEqual(actual['GIT_WORK_TREE'],str(target))
            self.assertNotIn('GIT_INDEX_FILE',actual)
            self.assertNotIn('GIT_CONFIG_COUNT',actual)

    def test_native_trivy_repository_controls_cannot_hide_secret(self):
        with tempfile.TemporaryDirectory() as directory:
            root=pathlib.Path(directory);source=root/'source';source.mkdir();private=root/'private';private.mkdir()
            value='ghp_'+scan.digest(b'synthetic-trivy-regression-not-a-credential')[:36]
            (source/'fixture.txt').write_text('token = "'+value+'"\n')
            (source/'trivy.yaml').write_text('scan:\n  skip-files:\n    - fixture.txt\n')
            (source/'.trivyignore').write_text('github-pat\n')
            command=scan.trivy_command(source,private)
            # Secret scanning needs no vulnerability DB or network access.
            command[command.index('--scanners')+1]='secret'
            env={k:v for k,v in os.environ.items() if not k.startswith('TRIVY_')}
            result,_=scan.execute(command,private,60,env)
            self.assertEqual(result.get('exitCode'),0)
            data=scan.load(private/'trivy.json')
            self.assertTrue(any(r.get('Secrets') for r in data['Results']))
            self.assertEqual(command[command.index('--ignorefile')+1],str(private/'trivy-empty.ignore'))

    def test_rule_hashes(self):
        rules=scan.ROOT/'tools/security/rules'
        for item in scan.load(rules/'manifest.json'):
            self.assertEqual(scan.digest((rules/(item['pack'].split('/')[-1]+'.json')).read_bytes()),item['sha256'])
if __name__=='__main__':unittest.main()
