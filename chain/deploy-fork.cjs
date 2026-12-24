// Deploys the whole Incognito stack to a LOOPBACK FORK ONLY and writes data/{deployment,abis}.json.
const assert = require('node:assert/strict');
const B = require('./base.cjs'), {fs, path, req, ethers, base, upstream, inkContracts} = B;
const {poseidonContract} = req('circomlibjs'), solc = req('solc'), {linkedBytecode} = require(path.join(__dirname, 'link.cjs'));
const url = process.env.RPC, out = process.env.DATA_DIR;
assert.equal(new URL(url).hostname, '127.0.0.1', 'fork only');
const rpc = new ethers.providers.JsonRpcProvider(url, B.CHAIN); rpc.pollingInterval = 200;
const SHIELD = 20, UNSHIELD = 30, LIMIT = ethers.utils.parseEther('0.5');
(async () => {
  if (process.env.COMPILE_ONLY !== '1') assert.match(await rpc.send('web3_clientVersion', []), /anvil/i);
  const read = f => ({content: fs.readFileSync(f, 'utf8')}), coreSrc = 'railgun/contracts/logic/RailgunSmartWallet.sol';
  const sources = {[coreSrc]: read(path.join(upstream, 'contracts/logic/RailgunSmartWallet.sol')), 'ExperimentalAdapt.sol': read(path.join(inkContracts, 'ExperimentalAdapt.sol')), 'IncognitoDeposit.sol': read(path.join(__dirname, 'contracts/IncognitoDeposit.sol'))};
  for (const f of ['IncognitoVerifierLockedAdmin', 'IncognitoV4Router', 'IncognitoNativeWithdrawal']) sources[f + '.sol'] = read(path.join(inkContracts, f + '.sol'));
  const res = JSON.parse(solc.compile(JSON.stringify({language: 'Solidity', sources, settings: {optimizer: {enabled: true, runs: 200}, outputSelection: {'*': {'*': ['abi', 'evm.bytecode', 'evm.deployedBytecode']}}}}), {import: n => {
    try { return {contents: fs.readFileSync(n.startsWith('railgun/') ? path.join(upstream, n.slice(8)) : path.join(base, 'node_modules', n), 'utf8')}; } catch { return {error: 'missing ' + n}; }}}));
  for (const e of res.errors || []) assert(e.severity !== 'error', e.formattedMessage);
  const art = (f, n = f) => res.contracts[f === n ? n + '.sol' : f][n], core = art(coreSrc, 'RailgunSmartWallet');
  if (process.env.COMPILE_ONLY === '1') return;
  req('ts-node').register({compiler: req.resolve('typescript'), transpileOnly: true, skipProject: true, compilerOptions: {module: 'CommonJS', target: 'ES2020', esModuleInterop: true, moduleResolution: 'Node'}});
  const circuit = require(path.join(upstream, 'helpers/logic/artifacts.ts')).getKeys(1, 2);
  const fresh = () => ethers.Wallet.createRandom();
  const admin = fresh().connect(rpc), relay = fresh(), treasury = fresh();
  for (const w of [admin, relay]) await rpc.send('anvil_setBalance', [w.address, ethers.utils.hexValue(ethers.utils.parseEther('5'))]);
  const gas = {};
  const deploy = async (n, abi, code, args = []) => { const c = await new ethers.ContractFactory(abi, code, admin).deploy(...args); gas[n] = Number((await c.deployTransaction.wait()).gasUsed); return c; };
  const put = (n, a, args) => deploy(n, a.abi, linkedBytecode(a, {}), args);
  const libs = {}; for (const i of [2, 3]) libs['PoseidonT' + (i + 1)] = (await deploy('Poseidon' + i, poseidonContract.generateABI(i), poseidonContract.createCode(i))).address;
  const creation = linkedBytecode(core, libs), vk = new ethers.utils.Interface(core.abi).getFunction('setVerificationKey').inputs[2], H = ethers.utils.keccak256;
  const locked = await put('lockedAdmin', art('IncognitoVerifierLockedAdmin'), [admin.address, treasury.address, H(creation), H(ethers.utils.defaultAbiCoder.encode([vk], [circuit.solidityVKey])), SHIELD, UNSHIELD]);
  const r = await (await locked.deploy(creation, circuit.solidityVKey)).wait(); gas.core = Number(r.gasUsed);
  const coreAddr = await locked.core();
  const adapt = await put('adapt', art('ExperimentalAdapt'), [coreAddr]);
  const router = await put('router', art('IncognitoV4Router'), [B.MANAGER, B.WETH]);
  const withdrawal = await put('withdrawal', art('IncognitoNativeWithdrawal'), [B.WETH, adapt.address, coreAddr]);
  const depositor = await put('deposit', art('IncognitoDeposit'), [B.WETH, coreAddr, LIMIT]);
  assert.equal(await (new ethers.Contract(coreAddr, core.abi, rpc)).owner(), locked.address);
  fs.mkdirSync(out, {recursive: true});
  const dep = {chainId: B.CHAIN, preview: true, core: coreAddr, adapt: adapt.address, router: router.address, nativeWithdrawal: withdrawal.address, deposit: depositor.address, lockedAdmin: locked.address, weth: B.WETH, quoter: B.QUOTER, relayer: relay.address, coreDeployBlock: r.blockNumber, shieldFeeBps: SHIELD, unshieldFeeBps: UNSHIELD, depositLimitWei: String(LIMIT)};
  fs.writeFileSync(path.join(out, 'deployment.json'), JSON.stringify(dep, null, 1));
  fs.writeFileSync(path.join(out, 'abis.json'), JSON.stringify({core: core.abi, adapt: adapt.interface.format('json') && art('ExperimentalAdapt').abi, router: art('IncognitoV4Router').abi, nativeWithdrawal: art('IncognitoNativeWithdrawal').abi, deposit: art('IncognitoDeposit').abi}));
  fs.writeFileSync(path.join(out, 'relay.key'), relay.privateKey, {mode: 0o600}); // throwaway fork key
  console.log(JSON.stringify({deployed: dep, gas, totalGas: Object.values(gas).reduce((a, b) => a + b, 0)}));
  process.exit(0);
})().catch(e => { console.error(String(e.stack || e).slice(0, 1500)); process.exit(1); });

