// Contract test: real OpenCode v2 subprocess, local HTTP protocol fixture.
const {createServer}=require('node:http')
const {randomUUID}=require('node:crypto')
const assert=require('node:assert/strict')
const {generate}=require('../dist/coding')
const key=randomUUID()
const content=JSON.stringify({files:[{name:'index.html',content:'<h1>Protocol test</h1>'}]})
const server=createServer(async(req,res)=>{
  assert.equal(req.headers.authorization===`Bearer ${key}`,true)
  let body=''
  for await(const chunk of req)body+=chunk
  const {model,stream}=JSON.parse(body)
  console.log('CLI request',req.url,model,stream)
  const base={id:'test',model,created:123}
  if(!stream){
    res.setHeader('Content-Type','application/json')
    return res.end(JSON.stringify({...base,choices:[{message:{role:'assistant',content},finish_reason:'stop'}]}))
  }
  res.setHeader('Content-Type','text/event-stream')
  for(const delta of [{role:'assistant',content},{}]){
    res.write(`data: ${JSON.stringify({...base,object:'chat.completion.chunk',choices:[{delta,index:0,finish_reason:delta.content?null:'stop'}]})}\n\n`)
  }
  res.end('data: [DONE]\n\n')
})
server.listen(0,'127.0.0.1',async()=>{
  try{
    const files=await generate({config:{model:'test-chat',url:`http://127.0.0.1:${server.address().port}/v1`},key},
      'build a website',AbortSignal.timeout(35000),console.log)
    assert.deepEqual(files,JSON.parse(content).files)
    console.log('CLI contract passed')
  }catch(err){console.error(err);process.exitCode=1}
  finally{server.close()}
})
