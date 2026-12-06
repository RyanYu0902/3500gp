import Link from 'next/link';
import '../static/style.css';
import { currentUser } from '../lib/session.js';
import { Brand } from '../components/ui.js';

export const metadata = { title: 'SwiftRoute — delivery, in motion', description: 'SwiftRoute makes parcel booking and tracking simple.' };
export const dynamic = 'force-dynamic';

export default async function Layout({ children }) {
  const user = await currentUser();
  const workspace = user?.role === 'admin' ? '/admin' : user?.role === 'delivery_staff' ? '/operations' : '/dashboard';
  return <html lang="en"><body><header className="header"><div className="container nav"><Brand/><nav className="nav-links" aria-label="Main navigation"><Link href="/">Home</Link><Link href="/track">Track shipment</Link>{user && ['admin', 'delivery_staff'].includes(user.role) ? <Link href="/operations">Dispatch operations</Link> : <Link href="/ship">Ship a parcel</Link>}</nav><div className="nav-actions">{user ? <><Link className="nav-signin" href={workspace}>My workspace</Link><form method="post" action="/api/logout"><button className="button button-small button-dark">Sign out ↗</button></form></> : <><Link className="nav-signin" href="/login">Sign in</Link><Link className="button button-small button-dark" href="/register">Get started ↗</Link></>}</div></div></header><main>{children}</main><footer className="footer"><div className="container footer-inner"><Brand/><p>Thoughtful logistics, from here to there.</p><span>Academic prototype · No real deliveries</span></div></footer></body></html>;
}
