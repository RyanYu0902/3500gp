import Link from 'next/link';
import { redirect } from 'next/navigation';
import { currentUser } from '../../lib/session.js';
import { query } from '../../lib/db.js';
import { Notifications, Status } from '../../components/ui.js';
import { ShipmentSearch } from '../../components/ShipmentSearch.js';
import { OrderSummary } from '../../components/OrderSummary.js';

export default async function Dashboard({ searchParams }) {
  const user = await currentUser();
  if (!user) redirect('/login');
  if (user.role === 'admin') redirect('/admin');
  if (user.role !== 'customer') redirect('/operations');
  const params = await searchParams;
  const search = typeof params.search === 'string' ? params.search.trim().slice(0, 100) : '';
  const status = typeof params.status === 'string' ? params.status.slice(0, 30) : '';
  const shipments = (await query("SELECT * FROM shipments WHERE user_id = $1 AND ($2 = '' OR tracking_no ILIKE '%' || $2 || '%' OR origin ILIKE '%' || $2 || '%' OR destination ILIKE '%' || $2 || '%') AND ($3 = '' OR status = $3) ORDER BY id DESC", [user.id, search, status])).rows;
  const counts = (await query('SELECT status, COUNT(*) AS count FROM shipments WHERE user_id = $1 GROUP BY status ORDER BY status', [user.id])).rows;
  const notifications = (await query('SELECT * FROM notifications WHERE user_id = $1 ORDER BY id DESC LIMIT 20', [user.id])).rows;
  return (
    <section className="page-section">
      <div className="container">
        <div className="page-heading heading-row">
          <div>
            <div className="section-kicker">YOUR WORKSPACE</div>
            <h1>Hello, {user.name.split(' ')[0]}<em>.</em></h1>
            <p>Manage your orders.</p>
          </div>
          <Link className="button button-dark" href="/ship">New shipment ↗</Link>
        </div>
        <Notifications notifications={notifications}/>
        <OrderSummary counts={counts}/>
        <div className="table-card">
          <div className="table-heading">
            <h2>Your orders</h2><span className="count-tag">{shipments.length} results</span>
          </div>
          <ShipmentSearch search={search} status={status}/>
          <div className="table-scroll">
            <table>
              <thead><tr><th>TRACKING NUMBER</th><th>ROUTE</th><th>SERVICE</th><th>STATUS</th><th>CREATED</th></tr></thead>
              <tbody>
                {shipments.map(shipment => (
                  <tr key={shipment.id}>
                    <td><Link className="table-link" href={`/shipment/${shipment.id}`}>{shipment.tracking_no}</Link></td>
                    <td>{shipment.origin} → {shipment.destination}</td>
                    <td>{shipment.service}</td>
                    <td><Status value={shipment.status}/></td>
                    <td>{shipment.created_at.slice(0, 10)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!shipments.length && <p>No matching orders.</p>}
        </div>
      </div>
    </section>
  );
}
