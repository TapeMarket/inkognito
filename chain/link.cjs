const {utils} = require('ethers');
function linkedBytecode(artifact, libraries) {
  let hex = artifact.evm.bytecode.object;
  for (const refs of Object.values(artifact.evm.bytecode.linkReferences)) {
    for (const [name, positions] of Object.entries(refs)) {
      const address = utils.getAddress(libraries[name]).slice(2).toLowerCase();
      for (const {start, length} of positions) {
        if (length !== 20) throw new Error('Invalid library reference');
        hex = hex.slice(0, start * 2) + address + hex.slice((start + length) * 2);
      }
    }
  }
  if (!/^[0-9a-fA-F]+$/.test(hex)) throw new Error('Unresolved bytecode');
  return `0x${hex}`;
}
module.exports = {linkedBytecode};
