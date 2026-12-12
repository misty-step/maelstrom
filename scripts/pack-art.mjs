import sharp from 'sharp'
import { readdir } from 'node:fs/promises'
const dir=process.argv[2]
if (!dir) throw new Error('Supply the Nano Banana render directory.')
for(const file of await readdir(dir)){
 const m=/^(ember|tide|bloom|dusk|dawn)(\d+)\.png$/.exec(file)
 const img=sharp(dir+'/'+file)
 if(['portal.png','arena.png'].includes(file)){
   await img.resize({width:2560,withoutEnlargement:true}).webp({quality:90}).toFile('public/art/'+file.replace('png','webp'))
 }
 if(!m)continue
 const {width,height}=await img.metadata()
 for (let i=0;i<24;i++) {
  const size=Math.round(Math.min(width/6,height/4)*0.935)
  await img.clone().extract({left:Math.round((i%6+.5)*width/6-size/2),top:Math.round((Math.floor(i/6)+.5)*height/4-size/2),width:size,height:size})
   .resize(440,440).webp({quality:85}).toFile('public/art/'+m[1]+m[2]+'-'+i+'.webp')
 }
}
