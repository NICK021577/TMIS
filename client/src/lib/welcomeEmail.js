/**
 * The email that goes with a temporary password. UniFyle has no email service yet, so the console shows this as a
 * draft to copy or open in the sender's mail app. When Global settings has a template (an approved application),
 * its wording is used and the sign-in details are added under it.
 */

const DEFAULT = {
  subject: 'Your UniFyle account for {{agency_name}}',
  body: 'Hello {{contact_name}},\n\nAn account has been prepared for you on UniFyle for {{agency_name}}.\n\nSign in here:\n{{sign_in_link}}',
};

export function welcomeEmail({ template, email, password, name, agency }) {
  const vars = { contact_name: name || 'there', agency_name: agency || 'your agency', sign_in_link: `${window.location.origin}/` };
  const fill = (text) => text.replace(/\{\{(\w+)\}\}/g, (_, key) => vars[key] ?? '');
  const base = template?.body ? template : DEFAULT;
  const subject = fill(base.subject || DEFAULT.subject);
  const body = [
    fill(base.body),
    '',
    'Your sign-in details',
    `Email: ${email}`,
    `Temporary password: ${password}`,
    '',
    'The first time you sign in, you will be asked to choose your own password before your workspace opens.',
    'Please keep this email private.',
  ].join('\n');
  return { subject, body, href: `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}` };
}
