// Run from repo root with Node 24, passing an optional examples folder.
import fs from 'node:fs'
import path from 'node:path'
import {pathToFileURL} from 'node:url'
const {auditFabricationPacket}=await import(pathToFileURL(path.resolve(process.argv[3]||'src/audit/fabricationAudit.ts')).href)
const read=n=>fs.readFileSync(path.join(process.argv[2]||'docs/round-3/examples','workshop-'+n),'utf8')
const base={manifest:JSON.parse(read('fabrication-manifest.json')),projectJson:JSON.parse(read('project.json')),shoppingCsv:read('shopping.csv')}
const tests={
 baseline:()=>{},
 incompatibleWidth:m=>m.stocks.find(s=>s.kind==='linear').widthIn=0.5,
 wrongSheet:m=>m.stocks[0].thicknessIn=0.1,
 negativePosition:m=>m.cuts.find(c=>c.kind==='linear').positionAlongIn=-50,
 wrongLength:m=>m.cuts.find(c=>c.kind==='linear').lengthIn=2,
 duplicatePhysicalCopy:m=>m.stocks[1].copyIndex=m.stocks[0].copyIndex,
 repeatedSheetOrder:m=>{const c=m.cuts.find(c=>c.kind==="sheet"&&c.cutOrder>1);c.cutOrder=1},
 zeroUsed:m=>m.stocks[0].usedQty=0,
 wrongLinearOrder:m=>m.cuts.find(c=>c.kind==="linear").cutOrder=-4,
 wrongOrder:m=>m.cuts[0].cutOrder=-4,
 duplicateLabel:m=>m.cuts[1].localLabel=m.cuts[0].localLabel,
 skidShortened:m=>m.geometry[0].size[2]=10,
 skidMoved:m=>m.geometry[0].center[0]+=1000,
 cyclicSteps:m=>m.steps[0].dependsOn=[m.steps[0].stepId],
 missingInstallation:m=>m.steps[0].partUnitIds=[],
 missingFlashing:m=>m.hardware=m.hardware.filter(h=>h.itemKey!=='flashing-roll-4in'),
 noShoppingRows:(m,x)=>x.shoppingCsv=x.shoppingCsv.split('\n')[0]+'\n',
 noStockCapacity:m=>m.stocks[0].initialQty=0,
 wrongHardwarePrice:m=>m.hardware[0].extended=99999,
 wrongProject:(m,x)=>x.projectJson.project.id='wrong-project',
 duplicateStock:m=>m.stocks.push(structuredClone(m.stocks[0]))
}
for(const [test,mutate] of Object.entries(tests)){
 const x=structuredClone(base)
 try{mutate(x.manifest,x)
 if(test!=='baseline'&&JSON.stringify(x)===JSON.stringify(base))throw Error('Fixture not matched')
 const r=auditFabricationPacket(x)
 console.log(test,r.ok?'PASS':'REJECT',r.counts.errors,'errors',r.counts.warnings,'warnings')
 }catch(e){console.log(test,'EXCEPTION',e.message)}
}
