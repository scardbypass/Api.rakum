// Keep the user's/admin's active flags intact. Only Tiket Pendakian's effective
// adapter is filtered by its source quota publishing flag. Other adapters retain
// their existing unknown/notice-calendar behavior.
const adapter="COALESCE(JSON_UNQUOTE(JSON_EXTRACT(CASE WHEN d.api_mode='custom' THEN d.config ELSE c.config END,'$.adapter')),'')";
const joins=' FROM destinations d JOIN areas a ON a.id=d.area_id JOIN categories c ON c.id=a.category_id';
const routeJoins=' FROM counters l JOIN destinations d ON d.id=l.destination_id JOIN areas a ON a.id=d.area_id JOIN categories c ON c.id=a.category_id';
const active='d.active AND a.active AND c.active';
const hasQuota='EXISTS (SELECT 1 FROM counters q WHERE q.destination_id=d.id AND q.active=1 AND q.quota_enabled=1)';
const destinationVisible="("+adapter+"<>'tiket' OR "+hasQuota+")";
const routeVisible="("+adapter+"<>'tiket' OR l.quota_enabled=1)";
const sourceStatus="CASE WHEN d.api_mode='inherit' AND JSON_UNQUOTE(JSON_EXTRACT(c.config,'$.adapter'))='tiket' THEN d.source_status ELSE 'unknown' END";

export function publicCatalog(rows){
  return {
    listDestinations:()=>rows('SELECT d.id,d.name,d.alias,'+sourceStatus+' source_status,a.name area,c.name category'+joins+' WHERE '+active+' AND '+destinationVisible+' ORDER BY d.sort_order,d.id'),
    listRoutes:()=>rows('SELECT l.id,l.name,l.destination_id,l.min_booking,d.name destination_name'+routeJoins+' WHERE l.active AND '+active+' AND '+routeVisible+' ORDER BY l.id'),
    listCounters:id=>rows('SELECT l.id,l.name,l.duration,l.min_booking,l.low_quota_threshold,l.quota_enabled'+routeJoins+' WHERE l.destination_id=? AND l.active AND '+active+' AND '+routeVisible+' ORDER BY l.id',[id]),
    lookupCounter:id=>rows('SELECT l.*,d.slug,d.source_status,d.api_mode,d.config custom_config,c.config category_config'+routeJoins+' WHERE l.id=? AND l.active AND '+active+' AND '+routeVisible,[id]),
    adminDestinations:()=>rows('SELECT d.*,a.category_id,CASE WHEN '+active+' AND '+destinationVisible+' THEN 1 ELSE 0 END public_visible,CASE WHEN NOT '+destinationVisible+' THEN 1 ELSE 0 END quota_hidden'+joins+' ORDER BY d.sort_order,d.id'),
    adminCounters:()=>rows('SELECT l.*,CASE WHEN l.active AND '+active+' AND '+routeVisible+' THEN 1 ELSE 0 END public_visible,CASE WHEN NOT '+routeVisible+' THEN 1 ELSE 0 END quota_hidden'+routeJoins+' ORDER BY l.id')
  };
}
