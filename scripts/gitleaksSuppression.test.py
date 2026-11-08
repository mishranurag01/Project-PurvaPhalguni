"""Native scanner suppression regressions; fixtures are synthetic, private and disposable."""
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
sys.dont_write_bytecode=True
spec=importlib.util.spec_from_file_location('scanner',Path(__file__).with_name('securityScan.py'))
scanner=importlib.util.module_from_spec(spec);spec.loader.exec_module(scanner)

class NativeSuppression(unittest.TestCase):
    def test_current_ignore_file_contents_are_scanned_and_mapped(self):
        with tempfile.TemporaryDirectory(prefix='gitleaks-control-') as directory:
            root=Path(directory);source=root/'source';source.mkdir();private=root/'private';private.mkdir()
            value='ghp_'+hashlib.sha256(b'synthetic-ignore-file-content-not-a-credential').hexdigest()[:36]
            (source/'.gitleaksignore').write_text('token = "'+value+'"\n')
            target,env,aliases=scanner.gitleaks_source('current',source,private,scanner.clean_git_env(os.environ))
            report=private/'report.json'
            result=subprocess.run([*scanner.gitleaks_command('current',target,private),'--redact=100','--exit-code','10','--report-format','json','--report-path',str(report)],cwd=private,env=env,capture_output=True,timeout=30)
            self.assertEqual(result.returncode,10)
            findings=json.loads(report.read_text());self.assertTrue(findings)
            for finding in findings:
                name=Path(finding['File']).name;self.assertEqual(aliases.get(name),'.gitleaksignore')

    def exercise(self, mode, suppression):
        with tempfile.TemporaryDirectory(prefix='gitleaks-policy-') as directory:
            root=Path(directory);repo=root/'repo';repo.mkdir();private=root/'private';private.mkdir()
            value='ghp_'+hashlib.sha256(b'pr51-synthetic-not-an-authentication-credential').hexdigest()[:36]
            suffix=' # gitleaks:allow' if suppression=='inline' else ''
            (repo/'fixture.txt').write_text('token = "'+value+'"'+suffix+'\n')
            env=scanner.clean_git_env(os.environ)
            for command in [['git','init','-q',str(repo)],['git','-C',str(repo),'add','fixture.txt'],['git','-C',str(repo),'-c','user.name=Scanner Test','-c','user.email=scanner@example.test','-c','commit.gpgsign=false','commit','-qm','synthetic fixture']]:
                subprocess.run(command,env=env,check=True,capture_output=True,timeout=20)
            env=scanner.clean_git_env(os.environ);env.pop('GITLEAKS_CONFIG',None);env.pop('GITLEAKS_CONFIG_TOML',None)
            def run(command, label):
                report=private/(label+'.json')
                result=subprocess.run([*command,'--redact=100','--exit-code','10','--report-format','json','--report-path',str(report)],cwd=repo,env=env,capture_output=True,timeout=30)
                self.assertIn(result.returncode,[0,10],'Scanner must execute successfully')
                return result.returncode,json.loads(report.read_text())
            def hardened_run(label):
                nonlocal env
                saved=env
                source,env,aliases=scanner.gitleaks_source(mode,repo,private,env)
                try:return run(scanner.gitleaks_command(mode,source,private),label)
                finally:env=saved
            _,baseline=hardened_run('baseline');self.assertTrue(baseline,'Built-in detector must find synthetic fixture')
            malicious='[extend]\nuseDefault = true\n[allowlist]\ndescription = "synthetic broad suppression"\npaths = [".*"]\n'
            if suppression=='config':(repo/'.gitleaks.toml').write_text(malicious)
            if suppression=='ignore':(repo/'.gitleaksignore').write_text('\n'.join((str(repo)+'/fixture.txt:'+f['RuleID']+':'+str(f['StartLine'])) if mode=='current' else f['Fingerprint'] for f in baseline)+'\n')
            if suppression=='environment':
                configuration=repo/'hostile.toml';configuration.write_text(malicious)
                env['GITLEAKS_CONFIG']=str(configuration);env['GITLEAKS_CONFIG_TOML']=malicious
            ordinary=['gitleaks','git' if mode=='history' else 'dir',str(repo)]
            if mode=='history':ordinary+=['--log-opts=--all --full-history --reflog']
            code,hidden=run(ordinary,'suppressed');self.assertEqual(code,0);self.assertEqual(hidden,[])
            code,visible=hardened_run('hardened')
            self.assertEqual(code,10);self.assertTrue(visible,'Repository controls must not hide candidates')

class NativeScannerControls(unittest.TestCase):
    def test_native_trivy_repository_controls_cannot_hide_secret(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory);source=root/'source';source.mkdir();private=root/'private';private.mkdir()
            value='ghp_'+scanner.digest(b'synthetic-trivy-regression-not-a-credential')[:36]
            (source/'fixture.txt').write_text('token = "'+value+'"\n')
            (source/'trivy.yaml').write_text('scan:\n  skip-files:\n    - fixture.txt\n')
            (source/'.trivyignore').write_text('github-pat\n')
            command=scanner.trivy_command(source,private)
            # Secret scanning needs no vulnerability DB or network access.
            command[command.index('--scanners')+1]='secret'
            env={k:v for k,v in os.environ.items() if not k.startswith('TRIVY_')}
            result,_=scanner.execute(command,private,60,env)
            self.assertEqual(result.get('exitCode'),0)
            data=scanner.load(private/'trivy.json')
            self.assertTrue(any(r.get('Secrets') for r in data['Results']))
            self.assertEqual(command[command.index('--ignorefile')+1],str(private/'trivy-empty.ignore'))

    def test_semgrep_inline_suppressions_cannot_hide_findings(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory)
            rules=root/'rules.json'
            rules.write_text(json.dumps({'rules':[{'id':'synthetic-call','languages':['python'],'message':'Synthetic regression','severity':'ERROR','pattern':'unsafe_call(...)'}]}))
            (root/'fixture.py').write_text('unsafe_call("fixture")  # nosemgrep: synthetic-call\n')
            report=root/'report.json'
            env=dict(os.environ,SEMGREP_SEND_METRICS='off',SEMGREP_ENABLE_VERSION_CHECK='0',SEMGREP_SETTINGS_FILE=str(root/'settings.yml'),SEMGREP_LOG_FILE=str(root/'semgrep.log'))
            for hardened in [False,True]:
                command=scanner.semgrep_command(['--config',str(rules)],report)
                if not hardened:command.remove('--disable-nosem')
                result,_=scanner.execute(command,root,60,env)
                self.assertEqual(result.get('exitCode'),1 if hardened else 0)
                self.assertEqual(len(scanner.load(report)['results']),1 if hardened else 0)

for mode in ['history','current']:
    for suppression in ['config','ignore','inline','environment']:
        def case(self, mode=mode, suppression=suppression):self.exercise(mode,suppression)
        setattr(NativeSuppression,'test_'+mode+'_'+suppression,case)
if __name__=='__main__':unittest.main()
