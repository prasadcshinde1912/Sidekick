const {test}=require('node:test')
const assert=require('node:assert/strict')
const {fitChat,restoreSizes,compact,expanded}=require('../dist/panel')
test('chat presets restore independently and clamp to a smaller display without losing the saved size',()=>{
  const saved={small:{width:365,height:450},big:{width:960,height:800},large:true}
  const loaded=restoreSizes(JSON.parse(JSON.stringify(saved)))
  assert.deepEqual(loaded,saved)
  assert.deepEqual(fitChat(loaded.big,{width:512,height:640}),{width:512,height:640})
  assert.deepEqual(loaded,saved)
  assert.deepEqual(restoreSizes(null),{large:false,small:compact,big:expanded})
  assert.deepEqual(restoreSizes({small:{width:'invalid',height:Infinity}}).small,compact)
  assert.deepEqual(fitChat({width:0,height:20},{width:800,height:700}),{width:320,height:308})
})
