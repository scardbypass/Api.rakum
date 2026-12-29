// Internal legacy areas keep existing destination IDs and upstream config intact.
// The new admin contract only requires category_id (Kawasan).
export async function resolveCategoryArea(rows,categoryId,destinationId){
  const fail=(statusCode,message)=>Object.assign(new Error(message),{statusCode});
  if(!Number.isSafeInteger(categoryId)||categoryId<1)throw fail(400,'Kawasan tidak valid');
  const [category]=await rows('SELECT id,name FROM categories WHERE id=?',[categoryId]);
  if(!category)throw fail(404,'Kawasan tidak ditemukan');
  let area;
  if(destinationId)[area]=await rows('SELECT a.id FROM destinations d JOIN areas a ON d.area_id=a.id WHERE d.id=? AND a.category_id=? AND a.active=1',[destinationId,categoryId]);
  if(!area)[area]=await rows('SELECT id FROM areas WHERE category_id=? AND active=1 ORDER BY id LIMIT 1',[categoryId]);
  if(!area){const r=await rows('INSERT INTO areas(category_id,name,active) VALUES (?,?,1)',[categoryId,category.name]);area={id:r.insertId}}
  return area.id;
}
