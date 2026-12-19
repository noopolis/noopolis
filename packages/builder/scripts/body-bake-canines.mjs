// @ts-check
// Bake the study's standing geometry into the street rig. No study code ships with Builder.
// Run from packages/builder after blender/build_bodies.py: node scripts/body-bake-canines.mjs <canine study dir> [breed...].
// It loads the worlds manifest, so build @noopolis/model first.
import {build} from 'esbuild'
import {readFileSync,renameSync,writeFileSync,rmSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {execFileSync} from 'node:child_process'
import {readGlb,dogBreeds,dogCoat,dogLegs,unpackRgb} from '../src/worlds/manifest.ts'

/** @typedef {typeof dogBreeds[number]} DogBreed */
/** @typedef {ReturnType<typeof readGlb>['meshes'] extends ReadonlyMap<string, infer M> ? M : never} GlbMesh */
/** @typedef {[tag: string, point: number[], fields: number[]]} Corner */

const study=process.argv[2]
if(!study)throw Error('Usage: node scripts/body-bake-canines.mjs <canine study dir> [breed...]')
const shared=resolve(import.meta.dirname,'../src/worlds/shared')
const result=await build({entryPoints:[resolve(study,'canine.mjs')],platform:'node',bundle:true,
  format:'esm',write:false,plugins:[{name:'parts',setup(builder){
    builder.onResolve({filter:/^@shared/},({path})=>({path:'file://'+join(shared,path.slice(8)),external:true}))
    builder.onLoad({filter:/canine\.mjs$/},({path})=>{
      const source=readFileSync(path,'utf8')
      if(!source.includes('return {...body,ears,'))throw Error('Check study part labels before importing')
      return {contents:source.replace('return {...body,ears,','return {...body,tags,ears,')}
    })
  }}]})
const bundle=result.outputFiles?.[0]
if(!bundle)throw Error('The study bundle is empty')
const {canine}=await import('data:text/javascript;base64,'+Buffer.from(bundle.contents).toString('base64'))
/** @type {(a: Float32Array, i: number, n: number) => number[]} */
const array=(a,i,n)=>Array.from(a.subarray(i*n,i*n+n))
/** @type {(name: string) => name is DogBreed} */
const isBreed=name=>dogBreeds.some(breed=>breed===name)
/**
 * @param {number} count
 * @param {(i: number) => Corner} read
 */
function indexed(count,read){
  const groups=new Map()
  for(let i=0;i<count;i+=3){
    const tri=[]
    for(let j=0;j<3;j++){
      const [tag,p,f]=read(i+j)
      if(!groups.has(tag))groups.set(tag,{seen:new Map(),points:[],fields:[],faces:[]})
      const {seen,points,fields,faces}=groups.get(tag)
      const key=[...p,...f].map(v=>Math.round(v*20000)).join('/')
      if(!seen.has(key)){seen.set(key,points.length);points.push(p);fields.push(f)}
      tri.push(seen.get(key))
      if(j===2)faces.push(tri)
    }
  }
  return [...groups].map(([tag,g])=>[tag,g.points,g.fields,g.faces])
}
/** @param {GlbMesh} m */
function original(m){
  return indexed(m.indices.length,i=>{
    const v=m.indices[i],part=v===undefined?undefined:m.parts[m.partOf[v]??-1]
    if(v===undefined||part===undefined)throw Error('No part for corner '+i)
    return [part,array(m.positions,v,3),array(m.fields,v,4)]
  })
}
const wanted=process.argv.slice(3)
for(const breed of new Set(wanted.length?wanted:dogBreeds)){
  if(!isBreed(breed))throw Error(breed)
  const path=join(shared,'three/bodies',breed+'.glb')
  const {meshes,extras}=readGlb(readFileSync(path))
  const id='street/'+breed
  const {shape,tags}=canine({id,breed},meshes.get('standing/near'),{frame:[1,0,0,dogLegs(breed)]},'standing','near')
  const {coat,palette}=dogCoat(breed,id)
  const paints=[unpackRgb(parseInt(coat.slice(1),16)),...palette.slice(0,2).map(unpackRgb)]
  const hair=new Set(['head','body','leg','foot','ear','tail','neck'])
  const street=indexed(tags.length,i=>{
    const p=array(shape.subarray(6*i),0,3)
    /** @type {[number, number, number]} */
    const c=[shape[6*i+3],shape[6*i+4],shape[6*i+5]]
    if(![...p,...c].every(Number.isFinite))throw Error('Invalid vertex for '+breed)
    // Keep eyes, nose, mouth and hardware literal. Fit fur to the nearest dye so each dog retains its coat.
    let fields=[...c,0],best=.015
    if(hair.has(tags[i]))for(const [j,color] of paints.entries()){
      /** @type {(a: readonly [number, number, number]) => number} */
      const dot=a=>color[0]*a[0]+color[1]*a[1]+color[2]*a[2]
      const k=Math.min(1.75,dot(c)/Math.max(.001,dot(color)))
      const error=(c[0]-k*color[0])**2+(c[1]-k*color[1])**2+(c[2]-k*color[2])**2
      if(error<best){best=error;fields=[k/2,0,0,(j+1)/255]}
    }
    return ['street',p,fields]
  })
  const all=[...meshes].filter(([key])=>key!=='street/near').map(([key,m])=>[key,original(m)])
  all.push(['street/near',street])
  const script='import json,sys,body_glb; models,extras=json.load(open(sys.argv[2]));body_glb.write_glb(sys.argv[1],models,extras,generator="Noopolis street animals")'
  const scratch=path+'.json.tmp'
  writeFileSync(scratch,JSON.stringify([all,extras]))
  try{execFileSync('python3',['-B','-c',script,path+'.tmp',scratch],{cwd:resolve(import.meta.dirname,'../blender')})}
  finally{rmSync(scratch)}
  const check=readGlb(readFileSync(path+'.tmp')).meshes.get('street/near')
  if(!check||check.indices.length!==tags.length||check.indices.length<3000)throw Error('Incomplete '+breed)
  renameSync(path+'.tmp',path)
  console.log(breed,tags.length/3,'triangles')
}
