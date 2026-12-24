const path = require('node:path');
const dir = path.resolve(__dirname, '../../public/circuit');
exports.getArtifact = (n,c) => {
  if (n !== 1 || c !== 2) throw Error('Only the 1x2 circuit is provisioned');
  return {wasm:path.join(dir,'wasm.bin'),zkey:path.join(dir,'zkey.bin'),vkey:require(path.join(dir,'vkey.json'))};
};
exports.listArtifacts = () => [{nullifiers:1,commitments:2}];
