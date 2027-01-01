# Draws docs/architecture.svg. Run: python scripts/diagram.py
o = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 620" font-family="Arial, sans-serif" font-size="15">',
     '<defs><marker id="a" markerWidth="10" markerHeight="8" refX="9" refY="4" orient="auto"><path d="M0 0L10 4L0 8z" fill="#334155"/></marker></defs>',
     '<rect width="1200" height="620" fill="#ffffff"/>']

def box(x, y, w, h, title, lines, fill="#eef2ff", stroke="#4f46e5"):
    o.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="10" fill="{fill}" stroke="{stroke}" stroke-width="2"/>')
    o.append(f'<text x="{x+w/2}" y="{y+28}" text-anchor="middle" font-weight="bold" font-size="17" fill="#0f172a">{title}</text>')
    for i, t in enumerate(lines):
        o.append(f'<text x="{x+w/2}" y="{y+52+i*20}" text-anchor="middle" fill="#334155">{t}</text>')

def arrow(d, label="", lx=0, ly=0, dash=False):
    extra = ' stroke-dasharray="7 5"' if dash else ''
    o.append(f'<path d="{d}" fill="none" stroke="#334155" stroke-width="2" marker-end="url(#a)"{extra}/>')
    if label:
        o.append(f'<text x="{lx}" y="{ly}" text-anchor="middle" font-size="13" fill="#0f172a">{label}</text>')

o.append('<text x="30" y="40" font-size="22" font-weight="bold" fill="#0f172a">Shopify webhooks: store first, process later</text>')
box(30, 120, 190, 110, "Shopify store", ["orders/create", "products/update"], "#ecfdf5", "#059669")
box(330, 120, 220, 130, "Webhook receiver", ["1. check HMAC", "2. insert event", "3. reply 200"])
box(660, 100, 240, 170, "Postgres", ["webhook_events", "unique event id", "status, attempts,", "next_attempt_at"], "#fff7ed", "#ea580c")
box(660, 390, 240, 130, "Workers", ["claim: SKIP LOCKED", "idempotent handlers", "backoff with jitter"])
box(980, 390, 190, 130, "Downstream", ["ERP, email,", "inventory, search", "(may be down)"], "#f8fafc", "#64748b")
box(980, 100, 190, 110, "Dead letters", ["status = dead", "inspect, replay"], "#fef2f2", "#dc2626")
box(330, 390, 220, 110, "Reconciliation", ["scheduled job finds", "missed events"], "#f8fafc", "#64748b")
box(30, 390, 190, 130, "Monitoring", ["oldest pending age", "dead count, retries", "receiver errors"], "#fefce8", "#ca8a04")

arrow("M220 165H328", "webhook", 274, 155)
arrow("M330 215H222", "200 fast", 276, 233, True)
arrow("M550 180H658", "insert", 604, 170)
arrow("M740 270V388", "claim", 712, 335)
arrow("M830 390V272", "done / retry", 880, 335)
arrow("M900 450H978", "call", 940, 440)
arrow("M900 150H978", "10 fails", 940, 140)
arrow("M440 390V330H620V230H658", "insert missing", 530, 320, True)
arrow("M330 470H275V260H125V232", "Admin API", 225, 280, True)
arrow("M660 520V570H125V522", "metrics and logs", 390, 560, True)

o.append('</svg>')
open("docs/architecture.svg", "w", encoding="utf-8").write("\n".join(o))
