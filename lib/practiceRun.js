// Practice runs of code the AI wrote (lib/gameBuilder.js, lib/appBuilder.js), away from the site: in a process of its
// own with no environment (so no keys), no file or network-module access, little memory and a time limit. A prompt can
// steer what the AI writes, so its code is treated as a stranger's. It also keeps the site responsive meanwhile.
const { spawn } = require('child_process');
const path = require('path');

const CHILD = path.join(__dirname, 'practiceChild.js');
const LOCK = ['--permission', '--experimental-permission'].find(f => process.allowedNodeEnvironmentFlags.has(f)); // (its name depends on the Node version)
const ARGS = ['--max-old-space-size=160', '--no-warnings', ...(LOCK ? [LOCK, '--allow-fs-read=' + CHILD] : []), CHILD];
const env = () => (process.platform === 'win32' ? { SystemRoot: process.env.SystemRoot } : {});

// code: a script whose last value is a string -> that string; throws { timedOut } if it never ends
function practice(code, ms = 4000) {
  return new Promise((ok, no) => {
    const c = spawn(process.execPath, ARGS, { env: env(), stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true }); let out = '', err = '', done = false;
    const end = (e, v) => { if (done) return; done = true; clearTimeout(T); c.kill('SIGKILL'); e ? no(e) : ok(v); };
    const T = setTimeout(() => end(Object.assign(new Error('timed out'), { timedOut: true })), ms + 6000); // (the child stops itself after ms; this is in case it can't)
    c.stdout.on('data', d => { if ((out += d).length > 2e6) end(new Error('too much output')); });
    c.stderr.on('data', d => { err = (err + d).slice(-2000); });
    c.on('error', e => end(Object.assign(e, { broken: true })));
    c.on('close', () => { if (done) return; let r; try { r = JSON.parse(out); } catch (e) { return end(Object.assign(new Error('the practice run stopped: ' + err.slice(-300)), { broken: !/heap|memory/i.test(err) })); }
      r.error ? end(Object.assign(new Error(r.error), { timedOut: /timed out/i.test(r.error) })) : end(null, r.value); });
    c.stdin.on('error', () => {}); c.stdin.end(JSON.stringify({ code, ms }));
  });
}

module.exports = { practice };
