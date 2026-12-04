export async function onRequestPost(context) {
  const { request, env } = context;

  try {
    const formData = await request.formData();
    const name = formData.get('name')?.trim();
    const email = formData.get('email')?.trim();
    const phone = formData.get('phone')?.trim() || 'Not provided';
    const therapist = formData.get('therapist')?.trim();
    const slot1 = formData.get('slot1')?.trim();
    const slot2 = formData.get('slot2')?.trim();
    const slot3 = formData.get('slot3')?.trim();
    const slot1Label = formData.get('slot1_label')?.trim();
    const slot2Label = formData.get('slot2_label')?.trim();
    const slot3Label = formData.get('slot3_label')?.trim();
    const token = formData.get('cf-turnstile-response');

    if (!name || !email || !therapist || !slot1 || !slot2 || !slot3) {
      return Response.json({ error: 'Missing required fields.' }, { status: 400 });
    }

    if (!token) {
      return Response.json({ error: 'Please complete the verification.' }, { status: 400 });
    }

    // Verify Turnstile token
    const turnstileRes = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        secret: env.TURNSTILE_SECRET_KEY,
        response: token,
        remoteip: request.headers.get('CF-Connecting-IP'),
      }),
    });

    const turnstileData = await turnstileRes.json();
    if (!turnstileData.success) {
      return Response.json({ error: 'Verification failed. Please try again.' }, { status: 403 });
    }

    // Send email via Mailgun
    const recipients = env.CONTACT_FORM_TO.split(',').map(e => e.trim());
    const mailgunUrl = `https://api.mailgun.net/v3/${env.MAILGUN_DOMAIN}/messages`;

    const emailBody = new URLSearchParams({
      from: `Better Lives Booking <noreply@${env.MAILGUN_DOMAIN}>`,
      to: recipients.join(','),
      'h:Reply-To': email,
      subject: `Booking request: ${name} \u2192 ${therapist}`,
      text: [
        'New booking request',
        '',
        `Client: ${name}`,
        `Email: ${email}`,
        `Phone: ${phone}`,
        '',
        `Requested therapist: ${therapist}`,
        '',
        'Preferred times:',
        `  1. ${slot1Label || slot1}`,
        `  2. ${slot2Label || slot2}`,
        `  3. ${slot3Label || slot3}`,
        '',
        `Reply to ${email} to confirm.`,
      ].join('\n'),
    });

    const mailRes = await fetch(mailgunUrl, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${btoa(`api:${env.MAILGUN_API_KEY}`)}`,
      },
      body: emailBody,
    });

    if (!mailRes.ok) {
      const err = await mailRes.text();
      console.error('Mailgun error:', err);
      return Response.json({ error: 'Failed to send booking request.' }, { status: 500 });
    }

    return Response.json({ success: true });
  } catch (err) {
    console.error('Booking form error:', err);
    return Response.json({ error: 'Server error.' }, { status: 500 });
  }
}
