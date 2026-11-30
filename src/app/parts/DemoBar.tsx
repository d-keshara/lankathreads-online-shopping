import { Icon, useToast } from '@demo/shell';
import { contact } from '../../config.ts';
import { store } from '../../data/store.ts';

export function DemoBar({ onLogout, who }: { onLogout: () => void; who: string }) {
  const toast = useToast();
  return (
    <div className="demobar">
      <span><b>Demo system</b> · sample data, resets every day · messages are previews, nothing is sent</span>
      <span className="sp" />
      <a href="/" target="_blank" rel="noreferrer"><Icon name="ext" size={13} />Shop website</a>
      <a href="/track.html" target="_blank" rel="noreferrer"><Icon name="truck" size={13} />Tracking page</a>
      <button onClick={async () => { await store.reset(); toast('Demo data reset'); }}><Icon name="refresh" size={13} />Reset</button>
      <a href={`https://wa.me/${contact.whatsappIntl}`} target="_blank" rel="noreferrer" className="by">Built by {contact.maker.name}</a>
      <button className="phone-out" onClick={onLogout}><Icon name="logout" size={13} />{who} · Sign out</button>
    </div>
  );
}
