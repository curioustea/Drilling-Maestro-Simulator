/** Reject truncated/poisoned data before mutating a live engine. */
export function validateData(value:unknown,depth=0):void {
  if (depth>25) throw new Error('Слишком сложное сохранение');
  if (typeof value==='number' && !Number.isFinite(value)) throw new Error('Некорректное число');
  if (value && typeof value==='object') {
    if (Array.isArray(value) && value.length>100000) throw new Error('Слишком большой массив');
    for (const [key,item] of Object.entries(value)) {
      if (['__proto__','prototype','constructor'].includes(key)) throw new Error('Недопустимый ключ');
      validateData(item,depth+1);
    }
  }
}
export function validateShape(template:unknown,value:unknown,path='state'):void {
  if (template===undefined || template===null) return;
  if (typeof template!==typeof value || value===null) throw new Error(`Повреждено сохранение: ${path}`);
  if (Array.isArray(template)) {
    if (!Array.isArray(value)) throw new Error(`Не массив: ${path}`);
    if (template.length) for (const item of value) validateShape(template[0],item,path+'[]');
  } else if (typeof template==='object') {
    for (const [key,item] of Object.entries(template)) validateShape(item,(value as Record<string,unknown>)[key],path+'.'+key);
  }
}
