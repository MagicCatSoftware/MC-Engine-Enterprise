// The other half of lib/practiceRun.js: runs one script in an empty context and prints { value } or { error } as JSON.
const vm = require('vm');
let text = '';
process.stdin.setEncoding('utf8').on('data', d => { text += d; }).on('end', () => {
  const { code, ms } = JSON.parse(text); let r;
  try { r = { value: String(vm.runInContext(code, vm.createContext(Object.create(null)), { timeout: ms })) }; } // (nothing of ours is handed in, not even an object)
  catch (e) { let m = 'error'; try { m = String((e && e.message) || e).slice(0, 500); } catch (x) {} r = { error: m }; }
  process.stdout.write(JSON.stringify(r));
});
