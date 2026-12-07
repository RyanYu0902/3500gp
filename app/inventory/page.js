import { notFound, redirect } from 'next/navigation';
import { query } from '../../lib/db.js';
import { currentUser } from '../../lib/session.js';
import { Message, PageHeading } from '../../components/ui.js';

export default async function Inventory({ searchParams }) {
  const user = await currentUser();
  if (!user) redirect('/login');
  if (user.role !== 'admin') notFound();
  const items = (await query('SELECT inventory.*, users.name AS editor FROM inventory LEFT JOIN users ON users.id = inventory.updated_by ORDER BY inventory.sku')).rows;
  const { message } = await searchParams;
  return <section className="page-section"><div className="container"><PageHeading kicker="OPERATIONS" title="Manage" emphasis="inventory." description="View and update stock quantities."/><Message value={message}/><div className="form-card"><h2>Add item</h2><form className="form-grid" method="post" action="/api/inventory/create"><label>SKU<input name="sku" maxLength={64} pattern="[A-Za-z0-9._\-]+" required/></label><label>Item name<input name="name" maxLength={200} required/></label><label>Quantity<input name="quantity" type="number" min="0" max="2147483647" step="1" required/></label><button className="button button-dark">Add item</button></form></div><div className="table-card"><div className="table-heading"><h2>Stock</h2></div><div className="table-scroll"><table><thead><tr><th>SKU</th><th>ITEM</th><th>QUANTITY</th><th>LAST UPDATED</th><th>UPDATE</th></tr></thead><tbody>{items.map(item => <tr key={item.id}><td>{item.sku}</td><td>{item.name}</td><td>{item.quantity}</td><td>{item.updated_at} UTC{item.editor && ` · ${item.editor}`}</td><td><form className="update-form" method="post" action={`/api/inventory/${item.id}/update`}><input type="hidden" name="version" value={item.version}/><label className="sr-only" htmlFor={`quantity-${item.id}`}>Quantity for {item.sku}</label><input id={`quantity-${item.id}`} name="quantity" type="number" min="0" max="2147483647" step="1" defaultValue={item.quantity} required/><button className="button button-dark">Update</button></form></td></tr>)}</tbody></table></div>{!items.length && <p>No inventory items yet.</p>}</div></div></section>;
}
