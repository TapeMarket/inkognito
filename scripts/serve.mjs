import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {extname} from 'node:path';
import coins from '../hosting/api/coins.js';
const types={'.json':'application/json','.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.svg':'image/svg+xml','.jpg':'image/jpeg','.woff2':'font/woff2'};
const host='127.0.0.1',port=Number(process.env.DEMO_PORT||4396);
let cached,expires=0;
createServer(async(req,res)=>{
  const fail=()=>{res.writeHead(404);res.end()};
  if(req.method!=='GET'||req.headers.host!==host+':'+port)return fail();
  let path=req.url.split('?')[0];
  if(path==='/api/coins'){
    if(Date.now()<expires){res.writeHead(200,{'content-type':'application/json'});res.end(cached);return}
    const end=res.end.bind(res);
    res.end=body=>{if(res.statusCode===200){cached=body;expires=Date.now()+60000}return end(body)};
    return coins(req,res);
  }
  if(path==='/')path='/index.html';
  if(path==='/app')path='/app.html';
  if(!/^\/(assets\/)?[\w-]+\.\w+$/.test(path)||!types[extname(path)])return fail();
  try{
    const body=await readFile('dist-look'+path);
    res.writeHead(200,{'content-type':types[extname(path)]});
    res.end(body);
  }catch{fail()}
}).listen(port,host,()=>console.log('Incognito demo http://'+host+':'+port));
