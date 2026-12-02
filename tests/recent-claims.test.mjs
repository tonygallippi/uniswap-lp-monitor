import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const rpc=await readFile(new URL('../src/rpc.mjs',import.meta.url),'utf8');
const history=await readFile(new URL('../src/history.mjs',import.meta.url),'utf8');
const {positionHistory,importClaim}=await import('data:text/javascript;base64,'+Buffer.from(rpc+'\n'+history).toString('base64'));
const manager='0x03a520b32c04bf3beef7beb72e919cf822ed34f1';
const COLLECT='0x40d0efd1a53d60ecbf40971b9daf7dc90178c3aadc7aab1765632738fa8b8f01';
const word=n=>BigInt(n).toString(16).padStart(64,'0');
const head=10_000_000,claimBlock=head-430_000,T=1_800_000_000;
const ts=n=>T-Math.round((head-n)/5);
const position={chain:'base',id:'6589714',block:head-5,checkedAt:new Date((ts(claimBlock)+86400)*1000).toISOString(),tokens:[{decimals:6,price:1,symbol:'USDC'},{decimals:18,price:2,symbol:'VVV'}],feesValue:100,value:10000,status:'in'};
const claimHash='0x'+'ab'.repeat(32);
const log={address:manager,topics:[COLLECT,'0x'+word(6589714)],blockNumber:'0x'+claimBlock.toString(16),logIndex:'0x11',transactionHash:claimHash,data:'0x'+word(0)+word(2_000_000)+word(3n*10n**18n),removed:false};
const savedHash='0x'+'11'.repeat(32);
function rpcResult(result){return {ok:true,status:200,json:async()=>({jsonrpc:'2.0',id:1,result})}}

test('a day-old Base claim is recovered when the explorer fails and an old cursor would have hidden it',async()=>{
 const original=globalThis.fetch;const spans=[],caches=[];let faults=1,minFrom=Infinity;
 globalThis.fetch=async(url,opts)=>{
  const u=String(url);
  if(u.includes('blockscout')){caches.push(opts?.cache);throw new TypeError('Load failed')}
  const body=JSON.parse(opts.body);
  if(body.method==='eth_blockNumber')return rpcResult('0x'+head.toString(16));
  if(body.method==='eth_getBlockByNumber'){const n=Number(BigInt(body.params[0]));return rpcResult({number:body.params[0],timestamp:'0x'+ts(n).toString(16)})}
  if(body.method==='eth_getLogs'){
   if(faults){faults--;throw new DOMException('Fetch is aborted','AbortError')}
   const from=Number(BigInt(body.params[0].fromBlock)),to=Number(BigInt(body.params[0].toBlock));
   minFrom=Math.min(minFrom,from);spans.push(to-from+1);
   return rpcResult(from<=claimBlock&&to>=claimBlock?[log]:[]);
  }
  throw Error('unexpected '+body.method);
 };
 try{
  // verifiedBlock sits near the head with no scanVersion, which is what the old 160k-block scan saved.
  const previous={rows:[{hash:savedHash,index:1,timestamp:T-8*86400,amounts:[1,1]}],verifiedBlock:head-1000};
  const h=await positionHistory(position,previous);
  assert.equal(h.status,'current');
  assert(caches.includes('no-store'));
  assert(minFrom<=claimBlock);
  assert(spans.some(span=>span>10000));
  assert(h.rows.some(r=>r.hash===claimHash&&r.timestamp===ts(claimBlock)&&r.amounts[0]===2&&r.amounts[1]===3));
  assert(h.rows.some(r=>r.hash===savedHash));
  assert.equal(h.verificationError,null);
  assert.equal(h.scanVersion,2);
 }finally{globalThis.fetch=original}
});

test('import still reads a Collect receipt when the first Base RPC aborts the way WebKit does',async()=>{
 const original=globalThis.fetch;const hash='0x'+'cd'.repeat(32);
 const receipt={status:'0x1',blockNumber:'0x3d8907c',logs:[{address:manager,topics:[COLLECT,'0x'+word(position.id)],logIndex:'0x11',transactionHash:hash,data:log.data}]};
 globalThis.fetch=async(url,opts)=>{
  if(String(url).includes('publicnode'))throw new DOMException('Fetch is aborted','AbortError');
  const body=JSON.parse(opts.body);
  if(body.method==='eth_getTransactionReceipt')return rpcResult(receipt);
  if(body.method==='eth_getBlockByNumber')return rpcResult({number:body.params[0],timestamp:'0x65000000'});
  throw Error('unexpected '+body.method+' '+url);
 };
 try{
  const rows=await importClaim(position,hash.toUpperCase());
  assert.equal(rows.length,1);assert.equal(rows[0].hash,hash);assert.equal(rows[0].index,17);assert.deepEqual(rows[0].amounts,[2,3]);assert.equal(rows[0].timestamp,0x65000000);
 }finally{globalThis.fetch=original}
});
