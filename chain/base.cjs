// Shared paths and helpers. The RAILGUN core is the pinned, unmodified upstream checkout.
const path = require('node:path'), fs = require('node:fs'), {createRequire} = require('node:module');
const base = path.resolve(__dirname, ".."), upstream = path.join(base, ".cache/railgun-contract"), inkContracts = path.join(__dirname, "contracts");
const req = createRequire(path.join(base, 'package.json'));
const {ethers} = req('ethers');
const CHAIN = 57073, MANAGER = '0x360E68faCcca8cA495c1B759Fd9EEe466db9FB32', QUOTER = '0x3972C00f7ed4885e145823eb7C655375d275A1C5', WETH = '0x4200000000000000000000000000000000000006', ORACLE = '0x420000000000000000000000000000000000000F';
module.exports = {path, fs, req, ethers, base, upstream, inkContracts, CHAIN, MANAGER, QUOTER, WETH, ORACLE, bn: x => BigInt(x.toString()), sleep: ms => new Promise(r => setTimeout(r, ms))};
