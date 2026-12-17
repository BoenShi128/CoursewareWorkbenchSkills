// Evaluates the keywords used by the bundled contract, not arbitrary JSON Schemas.
function schemaCheck(root, spec, value, path = '$') {
  const fail = label => `${path}: ${label}`;
  const check = (s,v=value,p=path) => schemaCheck(root,s,v,p);
  if(typeof spec==='boolean') return spec ? '' : fail('field not allowed');
  if(spec.$ref) {const ref=root.$defs[spec.$ref.slice('#/$defs/'.length)]; if(!ref)return fail('unknown contract');const e=check(ref);if(e)return e;}
  const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
  const obj=value!==null && typeof value==='object' && !Array.isArray(value);
  if(spec.type && !({object:obj,array:Array.isArray(value),string:typeof value==='string',integer:Number.isInteger(value),number:Number.isFinite(value),boolean:typeof value==='boolean',null:value===null}[spec.type]))return fail(`expected ${spec.type}`);
  if(own(spec,'const')&&spec.const!==value)return fail('unexpected value');
  if(spec.enum&&!spec.enum.includes(value))return fail('unexpected value');
  if(spec.oneOf&&spec.oneOf.filter(s=>!check(s)).length!==1) return fail('expected one allowed shape');
  if(spec.anyOf&&!spec.anyOf.some(s=>!check(s)))return fail('unsupported shape');
  for(const s of spec.allOf||[]){const e=check(s);if(e)return e;}
  if(spec.if&&!check(spec.if)&&spec.then){const e=check(spec.then);if(e)return e;}
  if(spec.not&&!check(spec.not))return fail('unexpected shape');
  if(typeof value==='string'){
    if(value.length<(spec.minLength??0)||value.length>(spec.maxLength??Infinity))return fail('invalid text length');
    if(spec.pattern&&!new RegExp(spec.pattern,'u').test(value))return fail('invalid text format');
    if(spec.format==='date-time'&&!(/^\d{4}-\d\d-\d\d[Tt]\d\d:\d\d:\d\d(?:\.\d+)?(?:[Zz]|[+-]\d\d:\d\d)$/.test(value)&&Number.isFinite(Date.parse(value))))return fail('invalid date');
  }
  if(typeof value==='number'&&(value<(spec.minimum??-Infinity)||value>(spec.maximum??Infinity)))return fail('number out of range');
  if(Array.isArray(value)){
    if(value.length<(spec.minItems??0)||value.length>(spec.maxItems??Infinity))return fail('invalid list length');
    if(spec.uniqueItems&&new Set(value.map(x=>JSON.stringify(x))).size!==value.length)return fail('duplicate values');
    if(spec.contains&&!value.some(v=>!check(spec.contains,v)))return fail('missing required member');
    if(spec.items)for(let i=0;i<value.length;i++){const e=check(spec.items,value[i],`${path}[${i}]`);if(e)return e;}
  }
  if(obj){
    for(const k of spec.required||[])if(!own(value,k))return fail(`missing ${k}`);
    for(const [k,v] of Object.entries(value)){
      if(spec.properties&&own(spec.properties,k)){const e=check(spec.properties[k],v,`${path}.${k}`);if(e)return e;}
      else if(spec.additionalProperties===false)return fail('unknown field');
    }
  }
  return '';
}
if(typeof module!=='undefined') module.exports=schemaCheck;
