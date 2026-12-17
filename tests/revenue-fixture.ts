import { bellWorld } from '../src/bellSet'

// Synthetic local-only receipts and miniature editions. No live Checkout calls.
export function revenueFixture() {
  const art = bellWorld()
  const edition = (id: string, name: string, slice: number) => {
    const data = JSON.stringify({
      ...art,
      id,
      name,
      cards: art.cards.slice(slice, slice + 6),
      extras: [],
      ideas: [],
      design: undefined,
    }).replaceAll("'", "''")
    return `INSERT INTO worlds VALUES('${id}','${name}','','Echoes','', '${data}')`
  }
  const receipt = (id: string, run: string, nano: number, service = 'writing') =>
    `INSERT INTO generation_events(run, at, kind, stage, service, call_id, nanodollars, detail)
       VALUES('${run}',1785000001000,'begin','${service}','${service}','${id}',NULL,'{"summary":"Started","model":"google/gemini-4-neon"}'),
             ('${run}',1785000002000,'end','${service}','${service}','${id}',${nano},'{"status":"ok","summary":"Complete"}')`
  return [
    `INSERT INTO accounts(id,name,created) VALUES ('private-owner','Private Player',1),('private-peer','Second Player',1)`,
    `INSERT INTO purchases(id,owner,created,checkout,paid,expired,amount) VALUES
      ('delivered-id','private-owner',1,'private-checkout-1',2,NULL,1500),
      ('active-id','private-peer',1,'private-checkout-2',2,NULL,1500),
      ('available-id','private-owner',1,'private-checkout-3',2,NULL,1500),
      ('open-id','private-peer',1,'private-checkout-4',NULL,NULL,1500),
      ('expired-id','private-owner',1,'private-checkout-5',NULL,2,1500)`,
    edition('lattice', 'The Glass Orchard', 1),
    edition('legacy', 'Last Ferry at Dusk', 32),
    edition('archival', 'The Unmarked Door', 45),
    edition('released', 'An Empty Vessel', 78),
    `INSERT INTO rooms(code,updated,phase,title,players,world_id,state,setup) VALUES
      ('TRACE1',2,'draft','',2,'lattice','{}','{"sponsor":{"purchase":"delivered-id","owner":"private-owner"},"runId":"first","studio":true,"started":1785000000000}'),
      ('TRACE2',2,'draft','',2,'lattice','{}','{"worldId":"lattice"}'),
      ('TRACE3',2,'lobby','',2,NULL,'{}','{"sponsor":{"purchase":"active-id","owner":"private-peer"},"runId":"working","job":{"lease":4102444800000},"started":1784900000000,"studio":true}'),
      ('TRACE4',2,'draft','',2,'legacy','{}','{"sponsor":{"studio":"private-link","owner":"private-owner"},"runId":"former","started":1784000000000,"studio":true}'),
      ('TRACE5',2,'draft','',2,'archival','{}','{}'),
      ('TRACE6',2,'draft','',2,'released','{}','{"sponsor":{"owner":"private-owner"},"runId":"declined","started":1783900000000,"studio":true}')`,
    `INSERT INTO library VALUES('private-owner','lattice',1785000060000),('private-peer','lattice',1785000080000)`,
    `INSERT INTO print_runs VALUES('first','TRACE1',84,1785000010000)`,
    `INSERT INTO generation_events(run,at,kind,stage,detail) VALUES
       ('first',1785000030000,'step','Published','{"summary":"Signed off","expected":1}'),
       ('former',1784000030000,'step','Published','{"summary":"Signed off","expected":1}'),
       ('declined',1783900030000,'step','Fallback','{"summary":"Returned","status":"fallback","expected":1}')`,
    receipt('a', 'first', 1820000000),
    receipt('b', 'working', 140000000),
    receipt('c', 'former', 200000000),
    receipt('d', 'declined', 120000000),
    receipt('e', 'orphan', 40000000),
    `INSERT INTO generation_events(run,at,kind,stage,service,call_id,detail)
       VALUES('working',1785000010000,'begin','Design','writing','no-receipt','{"summary":"Pending"}')`,
    ...Array.from({ length: 6 }, (_, i) => [
      `INSERT INTO print_sheets(run,sheet,id,created,result) VALUES('first',${i},'print-${i}',1785000010000,'ready')`,
      receipt('art-' + i, 'first', 80000000, 'art'),
    ]).flat(),
  ].map((sql) => sql.replaceAll('\n', ' ') + ';')
}
