import fs from 'node:fs'
const root='rustify/core_engine/'
fs.appendFileSync(root+'Cargo.toml','\n[dependencies.aftertone_phone]\npath="../../phone-core"\n')
const ffi=root+'src/ffi.rs'
const src=fs.readFileSync(ffi,'utf8')
const marker='pub(crate) fn dispatch(method: &str, args: &Value) -> String {'
if (!src.includes(marker)) throw Error('Rustify dispatcher changed')
fs.writeFileSync(ffi,src.replace(marker,marker+'\n    if method == "aftertone" { return get_runtime().block_on(aftertone_phone::dispatch(args)); }'))
