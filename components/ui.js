import Link from 'next/link';

export function Status({ value }) {
  return <span className={`status status-${value.toLowerCase().replaceAll(' ', '-')}`}>{value}</span>;
}
export function Message({ value }) {
  return value ? <div className="flash" role="status">{value}</div> : null;
}
export function Timeline({ events }) {
  return <div className="timeline">{events.map(event => <div className="timeline-item" key={event.id}><span className="timeline-dot"/><div><strong>{event.status}</strong><p>{event.description}</p>{event.actor_name && <small>Updated by {event.actor_name}</small>}</div><time>{event.event_time} UTC</time></div>)}</div>;
}
export function Notifications({ notifications }) {
  if (!notifications.length) return null;
  return <div className="result-card"><h2>Notifications</h2><ul>{notifications.map(item => <li key={item.id}><Link href={`/shipment/${item.shipment_id}`}>{item.message}</Link> · {item.created_at} UTC{!item.read_at && ' · New'}</li>)}</ul><form method="post" action="/api/notifications/read"><button className="button button-dark">Mark all as read</button></form></div>;
}
export function ShipmentSummary({ shipment }) {
  return <><div className="result-heading"><div><span className="section-kicker">TRACKING NUMBER</span><h2>{shipment.tracking_no}</h2></div><Status value={shipment.status}/></div><div className="route-panel"><div><small>FROM</small><strong>{shipment.origin}</strong></div><div className="route-line"><span>↗</span></div><div><small>TO</small><strong>{shipment.destination}</strong></div></div><div className="detail-stats"><div><small>SERVICE</small><strong>{shipment.service}</strong></div><div><small>WEIGHT</small><strong>{shipment.weight} kg</strong></div><div><small>EST. DELIVERY</small><strong>{shipment.estimated_delivery}</strong></div></div></>;
}
export function PageHeading({ kicker, title, emphasis, description }) {
  return <div className="page-heading"><div className="section-kicker"><span className="green-dot"/>{kicker}</div><h1>{title} <em>{emphasis}</em></h1><p>{description}</p></div>;
}
export function TrackingForm({ number = '' }) {
  return <form className="tracking-form" action="/track"><label className="sr-only" htmlFor="number">Tracking number</label><input id="number" name="number" defaultValue={number} placeholder="Enter your tracking number" required/><button className="button button-dark">Track parcel <span>↗</span></button></form>;
}
export function Brand() {
  return <Link className="brand" href="/"><span className="brand-mark">↗</span><span>swift<span>route</span><small>LOGISTICS</small></span></Link>;
}
