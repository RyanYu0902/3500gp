import { notFound, redirect } from 'next/navigation';
import { query } from '../../../../lib/db.js';
import { currentUser } from '../../../../lib/session.js';
import { validId } from '../../../../lib/rules.js';
import { PageHeading } from '../../../../components/ui.js';

export default async function EditShipment({ params }) {
  const user = await currentUser();
  if (!user) redirect('/login');
  if (user.role !== 'admin') notFound();
  const { id } = await params;
  if (!validId(id)) notFound();
  const shipment = (await query("SELECT * FROM shipments WHERE id = $1 AND status NOT IN ('Delivered', 'Cancelled')", [id])).rows[0];
  if (!shipment) notFound();
  const fields = [['sender_name', 'Sender name'], ['sender_phone', 'Sender phone'], ['sender_address', 'Sender address'], ['recipient_name', 'Recipient name'], ['recipient_phone', 'Recipient phone'], ['recipient_address', 'Recipient address'], ['origin', 'Origin'], ['destination', 'Destination'], ['description', 'Parcel description']];
  return <section className="page-section"><div className="container narrow"><PageHeading kicker="OPERATIONS" title="Edit" emphasis="shipment." description="Delivered and cancelled orders cannot be edited."/><form className="form-stack" method="post" action={`/api/operations/shipment/${id}/edit`}>{fields.map(([name, label]) => <label key={name}>{label}<input name={name} defaultValue={shipment[name]} maxLength={name.endsWith('phone') ? 25 : 200} required/></label>)}<label>Weight (kg)<input name="weight" type="number" min="0.1" max="70" step="0.1" defaultValue={shipment.weight} required/></label><label>Service<select name="service" defaultValue={shipment.service}><option>Standard</option><option>Express</option></select></label><button className="button button-dark">Save changes</button></form></div></section>;
}
