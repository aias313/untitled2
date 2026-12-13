export const NAV: { section: string; items: { href: string; label: string; replaces?: string }[] }[] = [
  { section: "", items: [{ href: "/", label: "Overview" }] },
  { section: "Sales", items: [
    { href: "/clients", label: "Clients" },
    { href: "/contacts", label: "Contacts" },
    { href: "/deals", label: "Pipeline" },
  ] },
  { section: "Work", items: [
    { href: "/projects", label: "Projects" },
    { href: "/tasks", label: "Tasks" },
    { href: "/time", label: "Time" },
  ] },
  { section: "Money", items: [
    { href: "/invoices", label: "Invoices" },
    { href: "/transactions", label: "Transactions" },
    { href: "/reports", label: "Reports" },
  ] },
  { section: "Marketing", items: [
    { href: "/social", label: "Social" },
    { href: "/email", label: "Email campaigns" },
    { href: "/email/lists", label: "Email lists" },
    { href: "/email/templates", label: "Email templates" },
  ] },
  { section: "Community", items: [
    { href: "/events", label: "Events" },
    { href: "/members", label: "Members" },
    { href: "/sponsors", label: "Sponsors" },
  ] },
  { section: "", items: [{ href: "/settings", label: "Settings" }] },
];
