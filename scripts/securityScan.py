#!/usr/bin/env python3
"""Local-only scanners. Raw output is private and temporary; reports contain no snippets."""
import argparse, re, shutil, datetime as dt, hashlib, json, os, pathlib, signal, subprocess, tempfile, time
ROOT = pathlib.Path(__file__).resolve().parents[1]
EXCLUDED = ('tools/security/rules/', 'security-reports/', 'docs/security/')
SUPPORTED = {'.ts','.tsx','.js','.jsx','.mjs','.cjs','.html','.yaml','.yml','.json','.py','.java','.sh','.toml','.rules'}

def clean_git_env(env):
    """Keep scans and disposable fixtures independent of hook/caller Git state."""
    return {key:value for key,value in env.items() if not key.startswith('GIT_')}

def semgrep_command(configs, target):
    return ['semgrep','scan','--oss-only','--metrics','off','--disable-version-check','--disable-nosem','--strict','--error','--timeout','10','--timeout-threshold','1','--max-target-bytes','0',*configs,'--json','--output',str(target),'.']

def trivy_command(source, private):
    config=private/'trivy-trusted.yaml';config.write_text('{}\n')
    ignore=private/'trivy-empty.ignore';ignore.write_text('')
    return ['trivy','fs','--config',str(config),'--ignorefile',str(ignore),
            '--scanners','vuln,secret,misconfig','--include-dev-deps','--list-all-pkgs',
            '--timeout','8m','--format','json','--output',str(private/'trivy.json'),str(source)]

def digest(data): return hashlib.sha256(data).hexdigest()
def execute(args, cwd, seconds, env=None):
    with tempfile.TemporaryFile() as output:
        start=time.monotonic()
        try:
            process=subprocess.Popen(args,cwd=cwd,stdout=output,stderr=subprocess.STDOUT,env=env,start_new_session=True)
            try: code=process.wait(timeout=seconds)
            except subprocess.TimeoutExpired:
                os.killpg(process.pid,signal.SIGKILL); process.wait(); return {'status':'ERROR','reason':'timeout','seconds':seconds}, b''
        except OSError: return {'status':'ERROR','reason':'unavailable'}, b''
        output.seek(0)
        return {'exitCode':code,'seconds':round(time.monotonic()-start,2)},output.read()

def tool_version(tool, arguments, env):
    attempts=[]
    for _ in range(2):
        run,raw=execute([tool,*arguments],ROOT,30,env)
        attempts.append(run)
        lines=raw.decode(errors='replace').strip().splitlines()
        if run.get('exitCode')==0 and lines: return lines[0],attempts
    return 'UNAVAILABLE',attempts

def gitleaks_command(mode, source, private):
    """Use built-in rules and private empty ignores; repository suppressions are untrusted."""
    config=private/'gitleaks-trusted.toml'
    ignore=private/'gitleaks-empty.ignore'
    config.write_text('[extend]\nuseDefault = true\n')
    ignore.write_text('')
    command=['gitleaks','git' if mode=='history' else 'dir',str(source)]
    if mode=='history': command+=['--log-opts=--all --full-history --reflog']
    return [*command,'--config',str(config),'--gitleaks-ignore-path',str(ignore),'--ignore-gitleaks-allow']

def gitleaks_source(mode, source, private, env):
    """Gitleaks also loads source/.gitleaksignore; isolate source without dropping its content."""
    scan_env=clean_git_env(env)
    scan_env.pop('GITLEAKS_CONFIG',None);scan_env.pop('GITLEAKS_CONFIG_TOML',None)
    aliases={}
    target=pathlib.Path(tempfile.mkdtemp(prefix='gitleaks-'+mode+'-',dir=private))
    if mode=='history':
        run,raw=execute(['git','rev-parse','--absolute-git-dir'],source,30,scan_env)
        if run.get('exitCode')!=0: raise ValueError('Cannot locate Git history')
        scan_env['GIT_DIR']=raw.decode().strip()
        scan_env['GIT_WORK_TREE']=str(target)
    else:
        shutil.copytree(source,target,dirs_exist_ok=True,ignore=shutil.ignore_patterns('.git'))
        ignore=target/'.gitleaksignore'
        if ignore.exists():
            descriptor,name=tempfile.mkstemp(prefix='control-content-',suffix='.txt',dir=target)
            os.close(descriptor);replacement=pathlib.Path(name)
            ignore.replace(replacement)
            aliases[replacement.name]='.gitleaksignore'
    return target,scan_env,aliases

def load(path): return json.loads(path.read_text())
def validate_report(data, kind):
    if kind=='gitleaks':
        valid=isinstance(data,list) and all(isinstance(x,dict) and {'RuleID','File','StartLine'}<=x.keys() for x in data)
    elif kind=='semgrep':
        valid=isinstance(data,dict) and all(isinstance(data.get(k),list) for k in ['results','errors']) and isinstance(data.get('paths',{}).get('scanned'),list)
    elif kind=='trivy':
        valid=isinstance(data,dict) and isinstance(data.get('Results'),list) and data.get('SchemaVersion')==2 and data.get('ArtifactType')=='filesystem'
    elif kind=='npm':
        valid=isinstance(data,dict) and isinstance(data.get('vulnerabilities'),dict) and isinstance(data.get('metadata',{}).get('vulnerabilities'),dict) and 'error' not in data
    else: valid=False
    if not valid: raise ValueError('Invalid scanner report schema')
    return data

def classify(run, valid, findings, accepted=(0,)):
    if run.get('status')=='ERROR' or run.get('exitCode') not in accepted or not valid: return 'ERROR'
    return 'FINDINGS' if findings else 'CLEAN'
def fresh(metadata, now):
    updated=dt.datetime.fromisoformat(metadata['UpdatedAt'].replace('Z','+00:00'))
    age=(now-updated).total_seconds()
    return -3600 <= age <= 48*3600

def main():
    parser=argparse.ArgumentParser();parser.add_argument('--output',required=True); args=parser.parse_args()
    report={'schemaVersion':1,'createdAt':dt.datetime.now(dt.timezone.utc).isoformat(),'scanners':{},'zap':{'status':'EXCLUDED','reason':'User policy'},'coverage':{}}
    env=dict(clean_git_env(os.environ),SEMGREP_SEND_METRICS='off',SEMGREP_ENABLE_VERSION_CHECK='0');env.pop('SEMGREP_APP_TOKEN',None);env.pop('GITLEAKS_CONFIG',None);env.pop('GITLEAKS_CONFIG_TOML',None)
    output=pathlib.Path(args.output).resolve()
    if output.is_relative_to(ROOT): raise SystemExit('Use an output directory outside the source tree')
    output.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='security-scan-') as temporary:
        private=pathlib.Path(temporary); snapshot=private/'source'; snapshot.mkdir();env['SEMGREP_SETTINGS_FILE']=str(private/'semgrep-settings.yml');env['SEMGREP_LOG_FILE']=str(private/'semgrep.log')
        run,raw=execute(['git','ls-files','-z','--cached','--others','--exclude-standard'],ROOT,30,env)
        if run.get('exitCode')!=0: raise SystemExit('Cannot enumerate source files')
        included=[];excluded=[]
        for name in sorted(set(raw.decode().split('\0'))-{''}):
            source=ROOT/name
            if not source.is_file(): continue
            if source.is_symlink(): excluded.append({'path':name,'reason':'symlink'});continue
            if name.startswith(EXCLUDED): excluded.append({'path':name,'reason':'scanner rules or human reports; not application source'});continue
            data=source.read_bytes()
            try: data.decode('utf8')
            except UnicodeDecodeError: data=b'\0'
            if b'\0' in data:
                excluded.append({'path':name,'reason':'binary/non-UTF8 asset'});continue
            target=snapshot/name;target.parent.mkdir(parents=True,exist_ok=True);target.write_bytes(data)
            included.append({'path':name,'sha256':digest(data),'bytes':len(data)})
        # Explicitly override Semgrep's default ignores (tests, dot directories, etc.).
        (snapshot/'.semgrepignore').write_text('')
        report['coverage']={'included':included,'excluded':excluded,'ignoredByGit':'Excluded: dependency/build/cache/private ignored files; use git check-ignore -v to inspect','firestore':'No native Firestore semantic parser; generic open-rule check plus emulator authorization suite required'}
        versions={};version_checks={}
        for tool,arguments in [('semgrep',['--version']),('gitleaks',['version']),('trivy',['--version']),('npm',['--version'])]:
            versions[tool],version_checks[tool]=tool_version(tool,arguments,env)
        report['versions']=versions;report['versionChecks']=version_checks
        # All seven original packs, pinned bytes with license metadata intact.
        configs=[];rules=ROOT/'tools/security/rules'
        try:
            for item in load(rules/'manifest.json'):
                path=rules/(item['pack'].split('/')[-1]+'.json')
                if digest(path.read_bytes())!=item['sha256']: raise ValueError('Rule digest mismatch')
                configs+=['--config',str(path)]
            configs+=['--config',str(ROOT/'tools/security/firestore-generic.json')]
            target=private/'semgrep.json'
            run,_=execute(semgrep_command(configs,target),snapshot,600,env)
            data=validate_report(load(target),'semgrep');errors=[{'type':e.get('type'),'path':e.get('path')} for e in data.get('errors',[])]
            findings=[{'rule':x['check_id'],'path':x['path'],'line':x['start']['line']} for x in data.get('results',[])]
            scanned=data.get('paths',{}).get('scanned',[])
            required={x['path'] for x in included if pathlib.Path(x['path']).suffix in {'.ts','.tsx','.js','.jsx','.mjs','.cjs','.html','.yaml','.yml','.py','.java','.rules'}}
            gaps=sorted(required-set(scanned))
            report['scanners']['semgrep']={**run,'status':classify(run,not errors and not gaps,findings,(0,1)),'errors':errors,'findings':findings,'scanned':scanned,'unexplainedGaps':gaps}
        except (OSError,ValueError,KeyError,TypeError,AttributeError) as error: report['scanners']['semgrep']={'status':'ERROR','reason':type(error).__name__}
        for mode in ['history','current']:
            target=private/('gitleaks-'+mode+'.json')
            run={}
            try:
                source,scan_env,aliases=gitleaks_source(mode,ROOT if mode=='history' else snapshot,private,env)
                command=gitleaks_command(mode,source,private)
                run,raw_log=execute([*command,'--redact=100','--exit-code','10','--report-format','json','--report-path',str(target)],private,300,scan_env)
                data=validate_report(load(target),'gitleaks');findings=[]
                for item in data:
                    path=item['File'].removeprefix(str(source)+'/')
                    findings.append({'rule':item['RuleID'],'path':aliases.get(path,path),'line':item['StartLine'],'commit':item.get('Commit',''),'fingerprint':item.get('Fingerprint','')})
                shallow=execute(['git','rev-parse','--is-shallow-repository'],ROOT,30,env)[1].strip()!=b'false'
                report['scanners']['gitleaks-'+mode]={**run,'status':classify(run,not shallow,findings,(0,10)),'findings':findings,'shallow':shallow,'commitsScanned':re.findall(r'(\d+) commits scanned',raw_log.decode(errors='replace'))}
            except (OSError,ValueError,KeyError,TypeError,AttributeError): report['scanners']['gitleaks-'+mode]={**run,'status':'ERROR','reason':'Invalid report'}
        target=private/'trivy.json'
        trivy_env={key:value for key,value in env.items() if not key.startswith('TRIVY_') or key=='TRIVY_CACHE_DIR'}
        run,_=execute(trivy_command(snapshot,private),private,540,trivy_env)
        try:
            data=validate_report(load(target),'trivy');results=[];findings=[]
            for result in data.get('Results',[]):
                results.append({'target':result['Target'].removeprefix(str(snapshot)+'/'),'type':result.get('Type'),'packages':len(result.get('Packages',[])),'packageVersions':sorted({(p['Name'],p['Version']) for p in result.get('Packages',[])})})
                for key,idkey in [('Vulnerabilities','VulnerabilityID'),('Secrets','RuleID'),('Misconfigurations','ID')]:
                    for finding in result.get(key,[]): findings.append({'target':result['Target'].removeprefix(str(snapshot)+'/'),'kind':key,'id':finding.get(idkey),'severity':finding.get('Severity')})
            metadata=load(pathlib.Path(os.environ.get('TRIVY_CACHE_DIR',str(pathlib.Path.home()/'.cache/trivy')))/'db/metadata.json')
            locks={x['path'] for x in included if x['path'].endswith('package-lock.json')}
            seen={r['target'].removeprefix(str(snapshot)+'/') for r in results if r['type']=='npm'}
            package_gaps={}
            for lock in sorted(locks):
                entries=load(snapshot/lock)['packages']
                expected={(v.get('name',k.rsplit('node_modules/',1)[-1]),v['version']) for k,v in entries.items() if k and 'version' in v}
                actual={tuple(pair) for r in results if r['target']==lock for pair in r['packageVersions']}
                if expected-actual: package_gaps[lock]=sorted(expected-actual)
            report['scanners']['trivy']={**run,'status':classify(run,not package_gaps and fresh(metadata,dt.datetime.now(dt.timezone.utc)) and locks<=seen,findings),'database':metadata,'results':results,'missingLocks':sorted(locks-seen),'missingPackages':package_gaps,'findings':findings}
        except (OSError,ValueError,KeyError,TypeError,AttributeError): report['scanners']['trivy']={**run,'status':'ERROR','reason':'Invalid report or database metadata'}
        for location in ['.','tools/browser']:
            run,raw=execute(['npm','audit','--json','--ignore-scripts'],ROOT/location,180,env)
            try:
                data=validate_report(json.loads(raw),'npm');vulnerabilities=data.get('vulnerabilities',{})
                report['scanners']['npm-audit:'+location]={**run,'status':classify(run,'metadata' in data and 'error' not in data,vulnerabilities,(0,1)),'counts':data.get('metadata',{}),'packages':sorted(vulnerabilities)}
            except (ValueError,TypeError,AttributeError): report['scanners']['npm-audit:'+location]={**run,'status':'ERROR','reason':'Invalid JSON'}
    states=[x['status'] for x in report['scanners'].values()]
    if 'UNAVAILABLE' in report['versions'].values(): states.append('ERROR')
    report['status']='ERROR' if 'ERROR' in states else 'FINDINGS' if 'FINDINGS' in states else 'CLEAN'
    (output/'summary.json').write_text(json.dumps(report,indent=2)+'\n')
    print(json.dumps({'status':report['status'],'scanners':{k:v['status'] for k,v in report['scanners'].items()}}))
    return 2 if report['status']=='ERROR' else 1 if report['status']=='FINDINGS' else 0
if __name__=='__main__': raise SystemExit(main())
