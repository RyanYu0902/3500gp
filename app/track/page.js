import { query } from '../../lib/db.js';
import { PageHeading, ShipmentSummary, Timeline, TrackingForm } from '../../components/ui.js';

export default async function Track({ searchParams }) {
  const params = await searchParams;
  const number = typeof params.number === 'string' ? params.number.trim().toUpperCase().slice(0, 100) : '';
  const result = number ? await query('SELECT id,tracking_no,origin,destination,service,weight,status,created_at,estimated_delivery FROM shipments WHERE tracking_no = $1', [number]) : { rows: [] };
  const shipment = result.rows[0];
  const events = shipment ? (await query('SELECT id,status,description,event_time FROM tracking_events WHERE shipment_id = $1 ORDER BY event_time DESC, id DESC', [shipment.id])).rows : [];
  return <section className="page-section"><div className="container narrow"><PageHeading kicker="ALWAYS IN THE KNOW" title="Let's find your" emphasis="parcel." description="Enter your tracking number to see where things stand."/><div className="track-search"><TrackingForm number={number}/></div>{number && !shipment && <div className="empty-state result-empty"><span>⌁</span><h3>We couldn't find that parcel.</h3><p>Check your tracking number and try again.</p></div>}{shipment && <div className="result-card"><ShipmentSummary shipment={shipment}/><div className="timeline-heading"><span className="section-kicker">THE JOURNEY SO FAR</span><h3>Shipment activity</h3></div><Timeline events={events}/><p className="privacy-note">Estimated delivery is illustrative. Tracking events are manually recorded in this prototype.</p></div>}</div></section>;
}
