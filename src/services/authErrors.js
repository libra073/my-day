/**
 * Turns Supabase auth errors into copy a couple can actually act on.
 * Supabase messages are stable enough to match on, but we keep the fallback.
 *
 * GoTrue 5xx payloads carry `msg` (not `message`), so supabase-js ends up with
 * the literal message "{}". Read every field the API uses before falling back.
 */
function readMessage(error) {
  const candidates = [error?.message, error?.msg, error?.error_description];
  for (const value of candidates) {
    if (typeof value !== 'string') continue;
    const text = value.trim();
    if (!text || text === '{}' || text.toLowerCase() === '[object object]') continue;
    return text;
  }
  return '';
}

export function friendlyAuthError(error, isSw = false) {
  const text = readMessage(error);
  const raw = text.toLowerCase();
  const code = String(error?.code || error?.error_code || '').toLowerCase();
  const serverFailed = Number(error?.status) >= 500 || code === 'unexpected_failure';

  if (raw.includes('email not confirmed') || code === 'email_not_confirmed') {
    return {
      text: isSw
        ? 'Thibitisha barua pepe yako kwanza — tumekutumia kiungo. Angalia inbox au spam.'
        : 'Confirm your email first — we sent you a link. Check your inbox or spam folder.',
      kind: 'unconfirmed',
    };
  }

  if (raw.includes('invalid login credentials') || code === 'invalid_credentials') {
    return {
      text: isSw ? 'Barua pepe au nenosiri si sahihi.' : 'That email or password is incorrect.',
      kind: 'field',
    };
  }

  if (
    raw.includes('already registered') ||
    raw.includes('already been registered') ||
    code === 'user_already_exists' ||
    code === 'email_exists'
  ) {
    return {
      text: isSw ? 'Barua pepe hii tayari ina akaunti.' : 'That email already has an account.',
      kind: 'exists',
    };
  }

  if (raw.includes('password should be at least') || code === 'weak_password') {
    return {
      text: isSw ? 'Nenosiri lihitaji herufi 6 au zaidi.' : 'Use at least 6 characters for your password.',
      kind: 'field',
    };
  }

  if (code === 'signup_disabled' || code === 'signups_not_allowed' || raw.includes('signups not allowed')) {
    return {
      text: isSw
        ? 'Usajili umezuiwa kwa sasa. Wasiliana na msaada ili uunde akaunti.'
        : 'Sign-ups are turned off right now. Contact support to create an account.',
      kind: 'generic',
    };
  }

  // Supabase refuses to *send mail* when the project mailer quota is exhausted.
  // That is an admin/SMTP problem, not "you clicked too many times".
  if (
    raw.includes('email rate limit') ||
    raw.includes('email sending') ||
    code.includes('email_send_rate') ||
    code.includes('over_email_send_rate_limit')
  ) {
    return {
      text: isSw
        ? 'Barua pepe haijatumwa: huduma ya barua pepe ya mradi imefikia kikomo. Msimamizi anahitaji kuweka SMTP, au jaribu tena baadaye.'
        : "We couldn't send the email: the project's email service is rate-limited. An admin needs to configure SMTP (Authentication → Emails), or you can try again later.",
      kind: 'mailer',
    };
  }

  // GoTrue could not hand the mail to its provider — confirmation, recovery,
  // magic link or email change all say "Error sending …". The step stops, and
  // no amount of retrying the form fixes SMTP.
  if (raw.includes('error sending') || raw.includes('smtp') || code.includes('email_send')) {
    return {
      text: isSw
        ? 'Barua pepe ambayo hatua hii inahitaji haikutumwa, kwa hiyo hatua haikukamilika. Huduma ya barua pepe ya tovuti (SMTP) imeharibika — jaribu tena baadaye au wasiliana na msaada.'
        : "We couldn't send the email this step needs, so it did not finish. The site's email service (SMTP) is broken — try again later or contact support.",
      kind: 'mailer',
    };
  }

  if (raw.includes('for security purposes') || raw.includes('rate limit') || raw.includes('too many') || code.includes('request_rate')) {
    return {
      text: isSw
        ? 'Umetuma maombi mengi. Subiri sekunde chache kisha jaribu tena.'
        : 'Too many attempts. Wait a few seconds and try again.',
      kind: 'throttled',
    };
  }

  if (raw.includes('invalid email') || raw.includes('unable to validate email')) {
    return {
      text: isSw ? 'Barua pepe hii haionekani sahihi.' : "That email address doesn't look right.",
      kind: 'field',
    };
  }

  // An empty / unreadable 5xx body (the "{}" case) is a server-side failure,
  // never something the person typing can fix.
  if (serverFailed || !text) {
    return {
      text: isSw
        ? 'Hatua hii haikukamilika: huduma yetu ya akaunti imepata hitilafu ya seva (mara nyingi huduma ya barua pepe). Tafadhali jaribu tena baada ya dakika chache, au wasiliana na msaada.'
        : 'We could not finish that step: our account service hit a server error (often the email service). Please try again in a few minutes, or contact support.',
      kind: 'generic',
    };
  }

  return {
    text: text || (isSw ? 'Hitilafu imetokea. Jaribu tena.' : 'Something went wrong. Please try again.'),
    kind: 'generic',
  };
}
