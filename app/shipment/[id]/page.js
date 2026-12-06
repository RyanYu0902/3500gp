import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { currentUser } from '../../../lib/session.js';
import { query } from '../../../lib/db.js';
import { validId } from '../../../lib/rules.js';
import { Message, ShipmentSummary, Timeline } from '../../../components/ui.js';

export default async function Detail({ params, searchParams }) {
  const user = await currentUser();
  if (!user) redirect('/login');
  const { id } = await params;
  if (!validId(id)) notFound();
  const shipment = (await query('SELECT * FROM shipments WHERE id = $1', [id])).rows[0];
  if (!shipment || !(user.id === shipment.user_id || user.role === 'admin' || (user.role === 'delivery_staff' && shipment.driver_id === user.id))) notFound();
  const events = (await query('SELECT tracking_events.*, users.name AS actor_name FROM tracking_events LEFT JOIN users ON users.id = tracking_events.user_id WHERE shipment_id = $1 ORDER BY event_time DESC, tracking_events.id DESC', [id])).rows;
  const canViewIssues = user.id === shipment.user_id || user.role === 'admin';
  const issues = canViewIssues ? (await query('SELECT * FROM shipment_issues WHERE shipment_id = $1 ORDER BY id DESC', [id])).rows : [];
  const { message } = await searchParams;
  return <section className="page-section"><div className="container narrow"><div className="page-heading"><Link className="back-link" href={user.role === 'admin' ? '/admin' : user.role === 'delivery_staff' ? '/operations' : '/dashboard'}>← Back to workspace</Link><div className="section-kicker">SHIPMENT DETAILS</div><h1>Shipment <em>details.</em></h1></div><Message value={message}/><div className="result-card"><ShipmentSummary shipment={shipment}/><div className="contact-grid"><div><span className="section-kicker">SENDER</span><strong>{shipment.sender_name}</strong><p>{shipment.sender_phone}<br/>{shipment.sender_address}</p></div><div><span className="section-kicker">RECIPIENT</span><strong>{shipment.recipient_name}</strong><p>{shipment.recipient_phone}<br/>{shipment.recipient_address}</p></div><div><span className="section-kicker">PARCEL</span><strong>{shipment.description}</strong></div></div><div className="timeline-heading"><h3>Shipment activity</h3></div><Timeline events={events}/></div>{canViewIssues && <div className="result-card issues-section"><div className="section-kicker">PRIVATE SUPPORT</div><h2>Shipment issues</h2><p className="muted">Reports and resolution notes are only visible to the shipment owner and operations.</p>{issues.length ? <div className="issue-list">{issues.map(issue => <article className="issue-item" key={issue.id}><div className="issue-header"><strong>{issue.issue_type}</strong><span>{issue.status}</span></div><p>{issue.description}</p><small>Reported {issue.created_at} UTC</small>{issue.resolution && <><p><strong>Resolution:</strong> {issue.resolution}</p><small>Resolved {issue.resolved_at} UTC</small></>}</article>)}</div> : <p>No issues reported for this shipment.</p>}{user.role === 'customer' && user.id === shipment.user_id && <form className="form-stack issue-form" method="post" action={`/api/shipment/${id}/issues`}><h3>Report an issue</h3><label>Issue type<select name="issue_type" required defaultValue=""><option value="">Select an issue</option><option>Shipping failure</option><option>Wrong goods</option></select></label><label>What happened?<textarea name="description" maxLength={500} required/></label><button className="button button-dark">Submit report ↗</button></form>}</div>}</div></section>;
}
