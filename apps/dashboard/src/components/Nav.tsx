const LINKS: [string, string][] = [
  ["/", "Today"],
  ["/money", "Money"],
  ["/pipeline", "Pipeline"],
  ["/projects", "Projects"],
  ["/inbox", "Inbox"],
  ["/approvals", "Approvals"],
  ["/agents", "Agents"],
  ["/outreach", "Outreach"],
  ["/reports", "Reports"],
  ["/settings", "Settings"],
  ["/system", "System"],
  ["/security", "Sign-in"],
];

/** The dashboard's menu. `current` is the path of the page showing it. */
export function Nav({ current }: { current: string }) {
  return (
    <nav aria-label="Dashboard" className="nav">
      <ul>
        {LINKS.map(([href, label]) => (
          <li key={href}>
            <a href={href} aria-current={href === current ? "page" : undefined}>
              {label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
