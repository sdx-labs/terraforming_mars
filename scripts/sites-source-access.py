import base64
import json
import os
import subprocess
import sys
import termios
from pathlib import Path

# Narrow replacement for the unavailable installed Sites Git helper. Credentials
# stay in hidden stdin and the child environment; neither config nor URLs store them.

mode = sys.argv[1]
if mode not in ('inspect', 'fetch', 'push'):
    raise SystemExit('Unsupported operation')
project_id = 'appgprj_6b0d9e90cdfc819189d70e26ce2587ce'
if json.loads(Path('.openai/hosting.json').read_text()).get('project_id') != project_id:
    raise SystemExit('Checkout Site identity mismatch')
if mode == 'push':
    clean = subprocess.run(['git', 'status', '--porcelain'], check=True, capture_output=True, text=True)
    if clean.stdout.strip():
        raise SystemExit('Commit the complete source before pushing')
tty = sys.stdin.isatty()
previous = termios.tcgetattr(sys.stdin.fileno()) if tty else None
if tty:
    hidden = termios.tcgetattr(sys.stdin.fileno())
    hidden[3] &= ~termios.ECHO
    termios.tcsetattr(sys.stdin.fileno(), termios.TCSANOW, hidden)
print('Ready for Sites credential JSON on stdin (input is hidden).', flush=True)
try:
    credential = json.loads(sys.stdin.readline())
finally:
    if previous:
        termios.tcsetattr(sys.stdin.fileno(), termios.TCSANOW, previous)
remote = credential['remote_url']
expected = 'https://git.chatgpt-team.site/98bd8442-23fa-4795-a225-9df07e19dd95/appgprj_6b0d9e90cdfc819189d70e26ce2587ce.git'
if remote != expected or credential.get('auth_mode') != 'http_extra_header' or credential.get('branch') != 'main':
    raise SystemExit('Credential target or mode mismatch')
token = credential['token']
if not isinstance(token, str) or not token or '\n' in token or '\r' in token:
    raise SystemExit('Invalid credential')
encoded = base64.b64encode(('x-access-token:' + token).encode()).decode()
env = {k:v for k,v in os.environ.items() if not k.startswith(('GIT_CONFIG_', 'GIT_TRACE', 'GIT_CURL_VERBOSE'))}
env.update(GIT_TERMINAL_PROMPT='0', GIT_CONFIG_COUNT='3',
    GIT_CONFIG_KEY_0='http.' + remote + '.extraHeader', GIT_CONFIG_VALUE_0='Authorization: Basic ' + encoded,
    GIT_CONFIG_KEY_1='credential.helper', GIT_CONFIG_VALUE_1='',
    GIT_CONFIG_KEY_2='http.followRedirects', GIT_CONFIG_VALUE_2='false')
args = ['git', 'ls-remote', '--heads', remote]
if mode == 'fetch':
    args = ['git', 'fetch', '--no-tags', remote, 'refs/heads/main:refs/remotes/sites/main']
if mode == 'push':
    args = ['git', 'push', '--porcelain', remote, 'HEAD:refs/heads/main']
result = subprocess.run(args, env=env, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, timeout=60)
for output in (result.stdout, result.stderr):
    output = output.replace(token, '[REDACTED]').replace(encoded, '[REDACTED]')
    if output:
        print(output, end='', flush=True)
print(json.dumps({'operation':mode, 'exit_code':result.returncode}))
raise SystemExit(result.returncode)
