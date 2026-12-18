import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync, readdirSync } from 'node:fs'

test('Upgrading keeps paintings, uncertain claims, legacy reservations and ledger history across a new attempt', (t) => {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  const migrate = (file: string) => db.exec(readFileSync('migrations/' + file, 'utf8'))
  readdirSync('migrations')
    .filter((f) => /^00\d\d_.*\.sql$/.test(f) && f < '0011')
    .sort()
    .forEach(migrate)
  db.exec(`INSERT INTO rooms(code,updated,phase,title,players,setup,state) VALUES
 ('REPLAY',1,'draft','',2,'{}','{}'), ('ACTIVE',1,'lobby','',2,'{"runId":"before","job":{"step":2}}','{}');
 INSERT INTO commissions VALUES('REPLAY',84,1),('ACTIVE',84,2);
 INSERT INTO paintings VALUES ('REPLAY',0,'art1',1,'ready',x'010203'),('ACTIVE',0,'art2',2,'ready',x'040506'),('ACTIVE',1,'unsure',3,'started',NULL);
 INSERT INTO generation_events(run,at,kind,stage,nanodollars,detail) VALUES('before',2,'end','art',123456,'{}');`)
  const prior = db.prepare('SELECT * FROM generation_events').all()
  migrate('0011_commission_attempts.sql')
  migrate('0012_product.sql')
  migrate('0013_dashboard.sql')
  assert.equal(db.prepare('SELECT count(*) n FROM dashboard_access').get()?.n, 0)
  db.exec(`INSERT INTO print_runs VALUES('after','ACTIVE',84,4);
 INSERT INTO print_sheets VALUES ('after',0,'art3',4,'ready',x'070809');`)
  assert.deepEqual(
    db
      .prepare('SELECT id,hex(image) data FROM sheet_images ORDER BY id')
      .all()
      .map((r) => [r.id, r.data]),
    [
      ['art1', '010203'],
      ['art2', '040506'],
      ['art3', '070809'],
    ],
  )
  assert.equal(
    db.prepare("SELECT result FROM print_sheets WHERE run='before' AND sheet=1").get()?.result,
    'started',
  )
  assert.throws(
    () => db.exec("INSERT INTO print_sheets VALUES('before',1,'duplicate',5,'started',NULL)"),
    /UNIQUE/,
  )
  assert.equal(
    db.prepare("SELECT reserved_cents FROM print_runs WHERE run='REPLAY'").get()?.reserved_cents,
    84,
  )
  assert.deepEqual(db.prepare('SELECT * FROM generation_events').all(), prior)
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), [])
})
