const COMMON='0xc36442b4a4522e871399cd717abdd847ab11fe88';
export const CHAINS={base:{name:'Base',id:8453,manager:'0x03a520b32c04bf3beef7beb72e919cf822ed34f1',rpc:['https://base-rpc.publicnode.com','https://mainnet.base.org'],price:'base'},ethereum:{name:'Ethereum',id:1,manager:COMMON,rpc:['https://ethereum-rpc.publicnode.com','https://eth.drpc.org','https://eth-mainnet.public.blastapi.io'],price:'ethereum'},arbitrum:{name:'Arbitrum',id:42161,manager:COMMON,rpc:['https://arbitrum-one-rpc.publicnode.com','https://arb1.arbitrum.io/rpc'],price:'arbitrum'},optimism:{name:'Optimism',id:10,manager:COMMON,rpc:['https://optimism-rpc.publicnode.com','https://mainnet.optimism.io'],price:'optimism'},polygon:{name:'Polygon',id:137,manager:COMMON,rpc:['https://polygon-bor-rpc.publicnode.com','https://polygon-rpc.com'],price:'polygon'}};
const word=n=>BigInt(n).toString(16).padStart(64,'0'),words=h=>{if(!/^0x(?:[0-9a-f]{64})+$/i.test(h))throw Error('Invalid contract response');return h.slice(2).match(/.{64}/g)},uint=x=>BigInt('0x'+x),signed=x=>Number(BigInt.asIntN(24,uint(x))),addr=x=>'0x'+x.slice(-40);
export function parsePosition(input){let u;try{u=new URL(input)}catch{throw Error('Paste a full Uniswap position URL.')}const m=u.pathname.match(/^\/positions\/v3\/([a-z]+)\/(\d+)\/?$/);if(u.protocol!=='https:'||u.hostname!=='app.uniswap.org'||!m)throw Error('Use a Uniswap v3 position link: app.uniswap.org/positions/v3/network/position-id');if(!CHAINS[m[1]])throw Error('Supported networks: Base, Ethereum, Arbitrum, Optimism and Polygon.');if(BigInt(m[2])<=0n||BigInt(m[2])>=2n**256n)throw Error('Invalid position ID.');return {chain:m[1],id:BigInt(m[2]).toString(),url:'https://app.uniswap.org/positions/v3/'+m[1]+'/'+BigInt(m[2]).toString()}}
async function rpc(endpoint,method,params){const r=await fetch(endpoint,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),signal:AbortSignal.timeout(15000)});const d=await r.json();if(!r.ok||d.error||!d.result)throw Error(method+' returned '+r.status+(d.error?.message?': '+d.error.message:''));return d.result}
function symbol(h){try{const b=words(h);const str=b.length===1?b[0]:h.slice(2+Number(uint(b[0]))*2+64,2+Number(uint(b[0]))*2+64+Number(uint(b[Number(uint(b[0]))/32]))*2);return new TextDecoder().decode(Uint8Array.from(str.match(/../g)||[],x=>parseInt(x,16))).replace(/\0/g,'').slice(0,24)||'Token'}catch{return 'Token'}}
export function amounts(L,lower,upper,sqrt,dec0,dec1){const a=1.0001**(lower/2),b=1.0001**(upper/2),s=Math.min(b,Math.max(a,sqrt));return [Number(L)*(b-s)/(s*b)/10**dec0,Number(L)*(s-a)/10**dec1]}
async function quotes(chain,tokens){try{const keys=tokens.map(t=>chain.price+':'+t.address),r=await fetch('https://coins.llama.fi/prices/current/'+keys.join(','),{signal:AbortSignal.timeout(7000)});if(!r.ok)throw Error();const d=await r.json();return keys.map(k=>{const q=d.coins?.[k];return q&&q.confidence>=0.5&&Math.abs(Date.now()/1000-q.timestamp)<3600&&Number.isFinite(q.price)&&q.price>0?q.price:null})}catch{return tokens.map(()=>null)}}
async function fetchPosition(input){const p=parsePosition(input),c=CHAINS[p.chain];let last;for(const endpoint of c.rpc){try{const head=await rpc(endpoint,'eth_blockNumber',[]);const block='0x'+(BigInt(head)-5n).toString(16);const call=async(to,data,from)=>rpc(endpoint,'eth_call',[{to,data,...from?{from}:{}},block]);const [raw,ownerRaw,factoryRaw]=await batchCalls(endpoint,[{to:c.manager,data:'0x99fbab88'+word(p.id)},{to:c.manager,data:'0x6352211e'+word(p.id)},{to:c.manager,data:'0xc45a0155'}],block);const w=words(raw),owner=addr(words(ownerRaw)[0]),tokens=[{address:addr(w[2])},{address:addr(w[3])}],fee=Number(uint(w[4]))/10000,lower=signed(w[5]),upper=signed(w[6]),L=uint(w[7]);const poolRaw=await call(addr(words(factoryRaw)[0]),'0x1698ee82'+w[2]+w[3]+w[4]),pool=addr(words(poolRaw)[0]);if(/^0x0{40}$/.test(pool))throw Error('Pool not found');const [slotRaw,...meta]=await batchCalls(endpoint,[{to:pool,data:'0x3850c7bd'},...tokens.flatMap(t=>[{to:t.address,data:'0x313ce567'},{to:t.address,data:'0x95d89b41',optional:true}])],block);tokens.forEach((t,i)=>{t.decimals=Number(uint(words(meta[i*2])[0]));if(t.decimals>36)throw Error('Unsupported token decimals');t.symbol=meta[i*2+1]?symbol(meta[i*2+1]):t.address.slice(0,6)});const slot=words(slotRaw),sqrt=Number(uint(slot[0]))/2**96,tick=signed(slot[1]),[a0,a1]=amounts(L,lower,upper,sqrt,tokens[0].decimals,tokens[1].decimals);tokens[0].amount=a0;tokens[1].amount=a1;
// eth_call simulates collect as owner at the same block; no signature or transaction.
const feePromise=call(c.manager,'0xfc6f7865'+word(p.id)+owner.slice(2).padStart(64,'0')+word(2n**128n-1n)+word(2n**128n-1n),owner).then(raw=>words(raw).slice(0,2).map((x,i)=>Number(uint(x))/10**tokens[i].decimals)).catch(()=>null);
const [fees,prices]=await Promise.all([feePromise,quotes(c,tokens)]);tokens.forEach((t,i)=>{t.fees=fees?fees[i]:null;t.price=prices[i];t.value=prices[i]==null?null:t.amount*prices[i];t.feeValue=fees&&prices[i]!=null?t.fees*prices[i]:null});const sum=key=>tokens.every(t=>t[key]!=null&&Number.isFinite(t[key]))?tokens.reduce((s,t)=>s+t[key],0):null;const adjust=10**(tokens[0].decimals-tokens[1].decimals);return {...p,network:c.name,fee,owner,pool,block:Number(BigInt(block)),checkedAt:new Date().toISOString(),status:L===0n?'closed':tick>=lower&&tick<upper?'in':'out',tokens,value:sum('value'),feesValue:sum('feeValue'),feesAvailable:!!fees,lower:1.0001**lower*adjust,upper:1.0001**upper*adjust,current:sqrt*sqrt*adjust,progress:Math.max(0,Math.min(1,(tick-lower)/(upper-lower)))};
}catch(e){last=e;console.warn('Position network failure',new URL(endpoint).hostname,e.message)}}throw Error('Position data temporarily unavailable: '+(last?.message||'network error'))}

async function batchCalls(endpoint,calls,block){
 const r=await fetch(endpoint,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(calls.map((x,i)=>({jsonrpc:'2.0',id:i+1,method:'eth_call',params:[{to:x.to,data:x.data},block]}))),signal:AbortSignal.timeout(15000)});
 const d=await r.json();if(!r.ok||!Array.isArray(d))return Promise.all(calls.map(async x=>{try{return await rpc(endpoint,'eth_call',[{to:x.to,data:x.data},block])}catch(e){if(x.optional)return null;throw e}}));
 return calls.map((x,i)=>{const item=d.find(y=>y.id===i+1);if(item?.error||!item?.result){if(x.optional)return null;throw Error('RPC contract read failed: '+(item?.error?.message||'missing result'))}return item.result});
}
export async function loadPosition(input){return fetchPosition(parsePosition(input).url)}

const COLLECT='0x40d0efd1a53d60ecbf40971b9daf7dc90178c3aadc7aab1765632738fa8b8f01',DECREASE='0x26f6a048ee9138f2c0ce266f322cb99228e8d619ae2bff30c67f8dcf9d2377b4';
const EXPLORERS={base:'https://base.blockscout.com',ethereum:'https://eth.blockscout.com',optimism:'https://optimism.blockscout.com',arbitrum:'https://arbitrum.blockscout.com',polygon:'https://polygon.blockscout.com'};
// Bump when the lookback rules change so a cursor saved by an older, shorter scan cannot hide a claim.
const SCAN_VERSION=2;
const BASE_MANAGER='0x03a520b32c04bf3beef7beb72e919cf822ed34f1';
// PublicNode serves filtered eth_getLogs for about 50_000 blocks. Stay under that cap.
const BASE_LOG_URLS=['https://base-rpc.publicnode.com'];
const BASE_RPC_URLS=['https://base-rpc.publicnode.com','https://mainnet.base.org','https://base.gateway.tenderly.co','https://base.drpc.org','https://1rpc.io/base','https://base.meowrpc.com'];
const LOG_CHUNK=45000;
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const hex=n=>'0x'+Number(n).toString(16);
function transient(e){
 const m=String(e?.message||'');
 return e?.name==='AbortError'||e?.name==='TimeoutError'||[408,429,403,502,503,525].includes(e?.status)||/aborted|timed out|Load failed|Failed to fetch|NetworkError|timeout/i.test(m);
}
function rangeError(e){return /block range|maximum block|exceed maximum|too many blocks|range too large|query returned more than/i.test(String(e?.message||'')+' '+String(e?.data||''))}
function statedMax(e){const m=String((e?.message||'')+' '+(e?.data||'')).match(/(?:maximum(?: block range)?(?: of)?|exceed maximum block range:)\s*:?\s*(\d+)/i);return m?Number(m[1]):0}
async function rpcFetch(url,method,params,timeout=20000){
 const r=await fetch(url,{method:'POST',headers:{'content-type':'application/json','accept':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),signal:AbortSignal.timeout(timeout)});
 let d;try{d=await r.json()}catch{const err=Error('RPC returned an unreadable response');err.status=r.status;throw err}
 if(!r.ok||d.error||d.result==null){const err=Error(d.error?.message||('RPC HTTP '+r.status));err.code=d.error?.code;err.data=typeof d.error?.data==='string'?d.error.data:'';err.status=r.status;throw err}
 return d.result;
}
async function baseCall(method,params,timeout=15000){
 let last;
 for(const url of BASE_RPC_URLS)for(let attempt=0;attempt<2;attempt++){
  try{return await rpcFetch(url,method,params,timeout)}catch(e){last=e;if(attempt===0&&transient(e)){await delay(250);continue}break}
 }
 throw last||Error('RPC unavailable');
}
function mergeClaims(...groups){
 const rows=groups.flatMap(group=>Array.isArray(group)?group:[]);
 return [...new Map(rows.filter(r=>r&&r.hash).map(r=>[String(r.hash).toLowerCase()+':'+Number(r.index),{...r,hash:String(r.hash).toLowerCase()}])).values()].sort((a,b)=>b.timestamp-a.timestamp);
}
export function yieldMetrics(position,history,now=Date.parse(position.checkedAt)){
 const rows=history.rows||[],last=rows[0]||null,days=(last?.timestamp||history.openedAt)?(now-(last?.timestamp||history.openedAt)*1000)/86400000:null,prices=position.tokens.map(t=>t.price),value=amounts=>amounts?.length===2&&prices.every(Number.isFinite)?amounts.reduce((s,a,i)=>s+Number(a)*prices[i],0):null;
 const usable=['current','saved'].includes(history.status)&&!history.principalWarning&&position.status!=='closed';
 const daily=usable&&position.feesValue!=null&&days>0?position.feesValue/days:null;
 const apy=daily!=null&&position.value>0?Math.expm1(365*Math.log1p(daily/position.value)):null;
 // Matches DeFi claim-interval backfill: first claim is only an anchor.
 const start=now-30*86400000,ordered=[...rows].sort((a,b)=>a.timestamp-b.timestamp),intervals=[];
 for(let i=1;i<ordered.length;i++)intervals.push({start:ordered[i-1].timestamp*1000,end:ordered[i].timestamp*1000,value:value(ordered[i].amounts)});
 if(usable&&(last||history.openedAt)&&position.feesValue!=null)intervals.push({start:(last?.timestamp||history.openedAt)*1000,end:now,value:position.feesValue});
 const dailyEstimates=[];let earned=0,covered=0;
 if(!history.principalWarning)for(let day=Math.floor(start/86400000)*86400000;day<now;day+=86400000){let amount=0,duration=0;for(const x of intervals){const overlap=Math.max(0,Math.min(x.end,day+86400000,now)-Math.max(x.start,day,start));if(overlap&&x.value!=null&&x.end>x.start){amount+=x.value*overlap/(x.end-x.start);duration+=overlap}}if(duration){dailyEstimates.push({day:new Date(day).toISOString().slice(0,10),earnings_usd:amount,covered_days:duration/86400000});earned+=amount;covered+=duration}}
 const windowDays=covered/86400000,trailing=windowDays>=1&&position.value>0?Math.expm1(Math.log1p(earned/position.value)*365/windowDays):null;
 return {lastClaim:last,sinceOpened:!last&&!!history.openedAt,daily,apy:Number.isFinite(apy)?apy:null,trailingApy:Number.isFinite(trailing)?trailing:null,windowDays,dailyEstimates,earningsUsd:earned,method:'Daily estimate = current unclaimed fees ÷ days since the latest recorded claim (or verified position opening when no claims exist). APY = (1 + daily estimate ÷ current deposited liquidity)^365 − 1. Assumes daily reinvestment and constant current liquidity; uses current token prices, excludes gas, and is not a forecast.',trailingMethod:'30-day estimate allocates claimed fees evenly between consecutive claims, plus current unclaimed fees since the latest claim, prorated to the window. First claim is only an anchor. Assumes full claims and constant current principal; deposits, withdrawals and partial claims can distort results. UTC day buckets; current token prices; excludes gas.'};
}
async function explorerLogs(p,topic,mint=false){const c=CHAINS[p.chain],q=new URLSearchParams({module:'logs',action:'getLogs',address:c.manager,fromBlock:'0',toBlock:'latest',topic0:topic,[mint?'topic3':'topic1']:'0x'+word(p.id),[mint?'topic0_3_opr':'topic0_1_opr']:'and'});let d;for(let attempt=0;attempt<3;attempt++){try{q.set('_',String(Date.now()));const r=await fetch(EXPLORERS[p.chain]+'/api?'+q,{cache:attempt?'reload':'no-store',signal:AbortSignal.timeout(20000)});d=await r.json();if(!r.ok||!Array.isArray(d.result)||d.result.length>=1000||!['0','1'].includes(d.status))throw Error('History source unavailable');break}catch(e){if(attempt===2)throw e;await delay(400*(attempt+1))}}for(const l of d.result)if(l.address?.toLowerCase()!==c.manager||l.topics?.[0]?.toLowerCase()!==topic||l.topics?.[mint?3:1]?.toLowerCase()!=='0x'+word(p.id)||l.removed)throw Error('Invalid history log');return d.result}
// NFT-specific endpoint provides an independent path when legacy log indexing fails.
async function openingTime(p,previous={}){
 if(Number.isFinite(previous.openedAt)&&previous.openedAt>0)return previous.openedAt;
 try{const transfers=await explorerLogs(p,'0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef',true);const mint=transfers.find(l=>/^0x0{64}$/i.test(l.topics?.[1]));if(Number(mint?.timeStamp)>0)return Number(mint.timeStamp)}catch{}
 const manager=CHAINS[p.chain].manager;let page={};
 for(let i=0;i<10;i++){
  const r=await fetch(EXPLORERS[p.chain]+'/api/v2/tokens/'+manager+'/instances/'+p.id+'/transfers?'+new URLSearchParams(page),{signal:AbortSignal.timeout(12000)});
  const d=await r.json();if(!r.ok||!Array.isArray(d.items))throw Error('Opening event unavailable');
  const mint=d.items.find(l=>/^0x0{40}$/i.test(l.from?.hash)&&l.token?.address_hash?.toLowerCase()===manager&&String(l.total?.token_id)===String(p.id));
  const timestamp=Date.parse(mint?.timestamp)/1000;if(Number.isFinite(timestamp)&&timestamp>0)return timestamp;
  if(!d.next_page_params)break;page=d.next_page_params;
 }
 return null;
}
// Base produces a block about every 200ms. A fixed 160_000-block lookback is only
// a few hours, so a claim from the previous day never enters the scan. Measure the
// chain's block interval and walk back at least 48 hours, or to the newest saved claim.
async function basePace(request){
 const call=request||((method,params)=>baseCall(method,params,15000));
 const head=Number(BigInt(await call('eth_blockNumber',[])));
 if(!Number.isSafeInteger(head)||head<1)throw Error('No Base RPC head available');
 const read=async n=>{const block=await call('eth_getBlockByNumber',[hex(n),false]);const num=Number(BigInt(block?.number)),ts=Number(BigInt(block?.timestamp));if(num!==n||!(ts>0))throw Error('Invalid claim block');return ts};
 const headTs=await read(head);
 const older=Math.max(0,head-5000);
 let perSec=5;
 if(older<head){try{const dt=headTs-await read(older);if(dt>0)perSec=(head-older)/dt}catch{/* keep the current Base default */}}
 if(!Number.isFinite(perSec)||perSec<0.2||perSec>20)perSec=5;
 return {head,headTs,perSec};
}
function scanFloor(pace,previous){
 const cushion=Math.ceil(pace.perSec*10*60);
 if(previous?.scanVersion===SCAN_VERSION&&Number.isSafeInteger(previous.verifiedBlock)&&previous.verifiedBlock>0&&previous.verifiedBlock<=pace.head)return Math.max(0,previous.verifiedBlock-cushion);
 const newest=Math.max(0,...(previous?.rows||[]).map(r=>Number(r.timestamp)||0));
 let seconds=48*3600;
 if(newest>0)seconds=Math.max(seconds,pace.headTs-newest+3600);
 seconds=Math.min(Math.max(seconds,3600),14*24*3600);
 return Math.max(0,pace.head-Math.ceil(seconds*pace.perSec)-cushion);
}
async function logsOn(url,start,end,topic){
 let step=end-start+1,guard=0,last;
 while(guard++<6){
  try{
   const logs=[];
   for(let from=start;from<=end;from+=step){
    const to=Math.min(end,from+step-1);
    const part=await rpcFetch(url,'eth_getLogs',[{address:BASE_MANAGER,fromBlock:hex(from),toBlock:hex(to),topics:[COLLECT,topic]}],20000);
    if(!Array.isArray(part))throw Error('Invalid recent claims');
    logs.push(...part);
   }
   return logs;
  }catch(e){
   last=e;const max=statedMax(e),next=max&&max<step?Math.max(500,max-1):Math.floor(step/2);
   if(!rangeError(e)||next<500||next>=step)throw e;step=next;
  }
 }
 throw last||Error('Log range unsupported');
}
async function fetchChunk(start,end,topic,request){
 if(request){
  let last;
  for(let attempt=0;attempt<3;attempt++){
   try{const logs=await request('eth_getLogs',[{address:BASE_MANAGER,fromBlock:hex(start),toBlock:hex(end),topics:[COLLECT,topic]}]);if(!Array.isArray(logs))throw Error('Invalid recent claims');return logs}
   catch(e){last=e;if(!transient(e)||attempt===2)throw e;await delay(10)}
  }
  throw last;
 }
 let last;
 for(const url of BASE_LOG_URLS)for(let attempt=0;attempt<3;attempt++){
  try{return await logsOn(url,start,end,topic)}catch(e){last=e;if(rangeError(e))break;if(attempt<2&&transient(e)){await delay(300*(attempt+1));continue}break}
 }
 throw last||Error('Claim log query failed');
}
function parseCollects(logs,start,end,topic,decimals){
 const rows=[];
 for(const l of logs||[]){
  try{
   const n=Number(BigInt(l.blockNumber));
   if(l.removed||l.address?.toLowerCase()!==BASE_MANAGER||l.topics?.[0]?.toLowerCase()!==COLLECT||l.topics?.[1]?.toLowerCase()!==topic||n<start||n>end)continue;
   if(!/^0x(?:[a-f0-9]{64}){3}$/i.test(l.data)||!/^0x[a-f0-9]{64}$/i.test(l.transactionHash))continue;
   const w=l.data.slice(2).match(/.{64}/g),amounts=[1,2].map((j,i)=>Number(BigInt('0x'+w[j]))/10**decimals[i]);
   if(!amounts.every(a=>Number.isFinite(a)&&a>=0)||!amounts.some(a=>a>0))continue;
   rows.push({hash:l.transactionHash.toLowerCase(),index:Number(BigInt(l.logIndex)),block:n,amounts});
  }catch{/* one bad log must not drop the rest of the chunk */}
 }
 return rows;
}
async function stampClaims(rows,request){
 if(!rows.length)return [];
 const call=request||((method,params)=>baseCall(method,params,15000)),blocks=new Map();
 for(const n of new Set(rows.map(r=>r.block))){
  try{const block=await call('eth_getBlockByNumber',[hex(n),false]);const ts=Number(BigInt(block.timestamp));if(Number(BigInt(block.number))!==n||!(ts>0))continue;blocks.set(n,ts)}catch{/* retry this claim on the next refresh */}
 }
 return rows.filter(r=>blocks.has(r.block)).map(r=>({hash:r.hash,index:r.index,timestamp:blocks.get(r.block),amounts:r.amounts}));
}
async function scanBaseCollects(p,previous={},request){
 const decimals=[p.tokens[0].decimals,p.tokens[1].decimals],topic='0x'+BigInt(p.id).toString(16).padStart(64,'0');
 const pace=await basePace(request),floor=scanFloor(pace,previous),found=[],chunks=[];
 for(let end=pace.head;end>=floor;){const start=Math.max(floor,end-(LOG_CHUNK-1));chunks.push([start,end]);end=start-1}
 let complete=true,failures=0;
 for(let i=0;i<chunks.length&&failures<2;){
  const batch=chunks.slice(i,i+2);
  const results=await Promise.all(batch.map(async ([start,end])=>{try{return {logs:await fetchChunk(start,end,topic,request)}}catch(error){return {error}}}));
  let failed=0;
  batch.forEach(([start,end],j)=>{if(results[j].error){complete=false;failed++}else found.push(...parseCollects(results[j].logs,start,end,topic,decimals))});
  failures=failed===batch.length?failures+1:0;i+=batch.length;
 }
 const stamped=await stampClaims(found,request);
 if(found.length!==stamped.length)complete=false;
 const out=[...new Map(stamped.map(r=>[r.hash+':'+r.index,r])).values()];
 out.complete=complete;if(complete){out.verifiedBlock=pace.head;out.scanVersion=SCAN_VERSION}
 return out;
}
async function latestBaseClaims(p,previous={},request){
 if(p.chain!=='base')return [];
 return scanBaseCollects(p,previous,request);
}
const BASE_CLAIM_CHECKPOINTS={'6079991':['0xfdfa589606e03325c22e864b347718a4a3615429b2e3f23019293695cc45d5bb']};
export async function importClaim(p,hash){
 if(!/^0x[0-9a-f]{64}$/i.test(hash))throw Error('Invalid transaction hash');
 try{const rows=await checkpointClaims(p,[hash.toLowerCase()]);if(!rows.length)throw Error('No matching successful Collect event');return rows}
 catch(e){if(e?.message==='No matching successful Collect event'||e?.message==='Receipt import currently supports Base only')throw e;if(transient(e))throw Error('Could not read that transaction on Base. Check the connection and try again.');throw e}
}
async function checkpointClaims(p,hashes=p.chain==='base'?BASE_CLAIM_CHECKPOINTS[String(p.id)]||[]:[]){
 if(!hashes.length)return [];if(p.chain!=='base')throw Error('Receipt import currently supports Base only');
 const rows=[];
 for(const hash of hashes){
  const receipt=await baseCall('eth_getTransactionReceipt',[hash],15000);
  if(!receipt||!/^0x0*1$/i.test(String(receipt.status||'')))continue;
  const logs=(receipt.logs||[]).filter(l=>l.address?.toLowerCase()===BASE_MANAGER&&l.topics?.[0]?.toLowerCase()===COLLECT&&l.topics?.[1]?.toLowerCase()==='0x'+word(p.id));
  if(!logs.length)continue;
  const block=await baseCall('eth_getBlockByNumber',[receipt.blockNumber,false],15000);
  const timestamp=Number(BigInt(block.timestamp));if(!(timestamp>0))throw Error('Invalid claim block');
  for(const log of logs){const w=words(log.data);const amounts=[Number(uint(w[1]))/10**p.tokens[0].decimals,Number(uint(w[2]))/10**p.tokens[1].decimals];if(!amounts.every(a=>Number.isFinite(a)&&a>=0))continue;rows.push({hash:hash.toLowerCase(),index:Number(BigInt(log.logIndex)),timestamp,amounts})}
 }
 return rows;
}
function savedCursor(verified,previous){
 return {verifiedBlock:verified?.complete?verified.verifiedBlock:(previous.scanVersion===SCAN_VERSION?previous.verifiedBlock:undefined),scanVersion:verified?.complete?SCAN_VERSION:(previous.scanVersion===SCAN_VERSION?previous.scanVersion:undefined)};
}
export async function positionHistory(position,previous={}){
 const p=position;
 try{const [logs,withdrawals]=await Promise.all([explorerLogs(p,COLLECT),explorerLogs(p,DECREASE)]);
 const rows=logs.map(l=>{const w=words(l.data);return {hash:l.transactionHash,index:Number(l.logIndex),timestamp:Number(l.timeStamp),amounts:[Number(uint(w[1]))/10**p.tokens[0].decimals,Number(uint(w[2]))/10**p.tokens[1].decimals]}});
 if(rows.some(r=>!/^0x[0-9a-f]{64}$/i.test(r.hash)||!(r.timestamp>0)||!r.amounts.every(a=>Number.isFinite(a)&&a>=0)))throw Error('Invalid history');
 let openedAt=previous.openedAt||null;if(!rows.length){try{openedAt=await openingTime(p,previous)}catch{}}
 if(!rows.length&&!openedAt&&!(previous.rows||[]).length)return await recentRpcHistory(position,previous);
 let verified=[],verificationError=null;try{verified=await latestBaseClaims(p,previous);if(p.chain==='base'&&verified.complete===false&&!verified.length)verificationError='Recent claims could not be rechecked against Base. Pull to refresh.'}catch(e){verificationError=e.message;console.warn('Recent claim verification unavailable',e)}
 let checkpoints=[];try{checkpoints=await checkpointClaims(p)}catch(e){console.warn('Claim checkpoint verification failed',e)}
 const merged=mergeClaims(previous.rows,rows,verified,checkpoints),cursor=savedCursor(verified,previous);
 const h={status:'current',...cursor,openedAt,source:verified.length?'On-chain events + recent RPC verification':'On-chain events',verificationError,partial:!!verificationError||(p.chain==='base'&&verified.complete!==true),checkedAt:new Date().toISOString(),rows:merged,principalWarning:withdrawals.length>0||!!previous.principalWarning};h.metrics=yieldMetrics(position,h);return h;
 }catch(explorerError){
  // Explorer failure must not prevent an independent recent-claim check.
  let rpcError=null;
  try{
   let verified=[];try{verified=await latestBaseClaims(p,previous)}catch(e){rpcError=e}
   let checkpoints=[];try{checkpoints=await checkpointClaims(p)}catch(e){console.warn('Claim checkpoint verification failed',e)}
   if(verified.length||checkpoints.length||verified.verifiedBlock){
    const rows=mergeClaims(previous.rows,verified,checkpoints),cursor=savedCursor(verified,previous);
    const h={status:'current',...cursor,source:'Direct Base RPC (explorer unavailable)',openedAt:previous.openedAt||null,checkedAt:new Date().toISOString(),rows,partial:verified.complete!==true,principalWarning:!!previous.principalWarning,verificationError:verified.complete?null:'Explorer unavailable and the recent-claim scan was interrupted. Pull to refresh.'};
    h.metrics=yieldMetrics(position,h);return h;
   }
  }catch(e){rpcError=e}
  if(p.chain!=='base'){try{return await recentRpcHistory(position,previous)}catch(e){rpcError=e}}
  const explorerReason=/Load failed|Failed to fetch|NetworkError/i.test(explorerError?.message||'')?'The claim index did not respond ('+explorerError.message+')':(explorerError?.message||'unavailable');
  const reason=transient(rpcError)?'The Base claim request was interrupted before it finished. Pull to refresh.':(rpcError?.message||'no recent claim detected');
  return {status:'unavailable',rows:previous.rows||[],checkedAt:null,error:'Explorer: '+explorerReason+'; RPC: '+reason};
 }
}

// Public RPC fallback: scan backwards to establish the latest claim, rather
// than presenting an incomplete scan as lifetime history.
export async function recentRpcHistory(p,previous={},request){
 if(p.chain==='base'){
  const found=await latestBaseClaims(p,previous,request);
  if(!found.length&&!found.verifiedBlock&&!(previous.rows||[]).length)throw Error('No recent claim or opening found in RPC scan');
  return {status:'current',source:'Direct blockchain RPC',verifiedBlock:found.verifiedBlock,scanVersion:found.scanVersion,openedAt:previous.openedAt||null,checkedAt:new Date().toISOString(),rows:mergeClaims(previous.rows,found),partial:found.complete!==true,scannedTo:found.verifiedBlock,principalWarning:!!previous.principalWarning};
 }
 const configs={ethereum:{manager:'0xc36442b4a4522e871399cd717abdd847ab11fe88',rpc:'https://eth.drpc.org'}},config=configs[p.chain];if(!config)throw Error('History RPC unsupported');const manager=config.manager,transfer='0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef',id='0x'+BigInt(p.id).toString(16).padStart(64,'0');
 const call=request|| (async(method,params)=>{for(let attempt=0;attempt<5;attempt++){if(attempt)await new Promise(resolve=>setTimeout(resolve,1500*attempt));const r=await fetch(config.rpc,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),signal:AbortSignal.timeout(12000)});const d=await r.json();if((r.status===429||d.error?.code===-32005)&&attempt<4)continue;if(!r.ok||d.error||d.result==null)throw Error('History RPC unavailable');await new Promise(resolve=>setTimeout(resolve,350));return d.result}throw Error('History RPC rate limited')});
 const head=p.block,hex=n=>'0x'+n.toString(16),found=[];let low=head,withdrawn=false,mint=null;
 if(!Number.isSafeInteger(head)||head<0)throw Error('History RPC unsupported');
 for(let batch=0;batch<76;batch++){
  const ranges=Array.from({length:4},(_,i)=>{const end=head-(batch*4+i)*1000;return {end,start:Math.max(0,end-999)}}).filter(x=>x.end>=0);
  if(!ranges.length)break;
  const results=[];for(const x of ranges){const logs=await call('eth_getLogs',[{address:manager,fromBlock:hex(x.start),toBlock:hex(x.end),topics:[[COLLECT,DECREASE],id]}]);results.push({...x,logs});if(logs.some(l=>l.topics?.[0]?.toLowerCase()===COLLECT))break;const mints=await call('eth_getLogs',[{address:manager,fromBlock:hex(x.start),toBlock:hex(x.end),topics:[transfer,'0x'+'0'.repeat(64),null,id]}]);if(!Array.isArray(mints))throw Error('Invalid opening events');for(const l of mints){if(l.removed||l.address?.toLowerCase()!==manager||l.topics?.[0]?.toLowerCase()!==transfer||!/^0x0{64}$/i.test(l.topics?.[1])||l.topics?.[3]?.toLowerCase()!==id||Number(BigInt(l.blockNumber))<x.start||Number(BigInt(l.blockNumber))>x.end)throw Error('Invalid opening event');mint=l;}if(mint)break;}
  for(const x of results){if(!Array.isArray(x.logs))throw Error('Invalid RPC logs');low=Math.min(low,x.start);for(const l of x.logs){if(l.removed||l.address?.toLowerCase()!==manager||l.topics?.[1]?.toLowerCase()!==id||![COLLECT,DECREASE].includes(l.topics?.[0]?.toLowerCase())||Number(BigInt(l.blockNumber))<x.start||Number(BigInt(l.blockNumber))>x.end)throw Error('Invalid RPC log');if(l.topics[0].toLowerCase()===DECREASE)withdrawn=true;else found.push(l)}}
  if(found.length||mint||low===0)break;
 }
 if(!found.length&&!mint)throw Error('No recent claim or opening found in RPC scan');
 const blocks=new Map();await Promise.all([...new Set([...found,...mint?[mint]:[]].map(l=>l.blockNumber))].map(async b=>{const d=await call('eth_getBlockByNumber',[b,false]);if(!d||d.number!==b||!(Number(BigInt(d.timestamp))>0))throw Error('Invalid claim block');blocks.set(b,Number(BigInt(d.timestamp)))}));
 const rows=found.map(l=>{if(!/^0x(?:[a-f0-9]{64}){3}$/i.test(l.data)||!/^0x[a-f0-9]{64}$/i.test(l.transactionHash))throw Error('Invalid claim');const w=l.data.slice(2).match(/.{64}/g);return {hash:l.transactionHash,index:Number(BigInt(l.logIndex)),timestamp:blocks.get(l.blockNumber),amounts:[1,2].map((j,i)=>Number(BigInt('0x'+w[j]))/10**p.tokens[i].decimals)}});
 const merged=[...new Map([...(previous.rows||[]),...rows].map(r=>[r.hash+':'+r.index,r])).values()].sort((a,b)=>b.timestamp-a.timestamp);
 return {status:'current',source:'Direct blockchain RPC',openedAt:mint?blocks.get(mint.blockNumber):previous.openedAt||null,checkedAt:new Date().toISOString(),rows:merged,partial:previous.partial!==false,scannedFrom:low,scannedTo:head,principalWarning:withdrawn||!!previous.principalWarning};
}
