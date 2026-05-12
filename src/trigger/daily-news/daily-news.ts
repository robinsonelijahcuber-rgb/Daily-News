import { schedules } from "@trigger.dev/sdk";

// ─── Types ───────────────────────────────────────────────────────────────────

interface NewsResult {
  answer: string;
  citations: string[];
}

// ─── Perplexity search ────────────────────────────────────────────────────────

async function searchPerplexity(query: string, apiKey: string): Promise<NewsResult> {
  const response = await fetch("https://api.perplexity.ai/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "sonar-pro",
      messages: [
        {
          role: "system",
          content:
            "You are a professional news analyst. Provide concise, factual news summaries. " +
            "Use bullet points for individual stories. Be specific — include company names, " +
            "numbers, and outcomes. Present all political perspectives fairly without bias.",
        },
        { role: "user", content: query },
      ],
      return_citations: true,
    }),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Perplexity API error ${response.status}: ${text}`);
  }

  const data = (await response.json()) as {
    choices: Array<{ message: { content: string } }>;
    citations?: string[];
  };

  return {
    answer: data.choices[0].message.content,
    citations: data.citations ?? [],
  };
}

// ─── Gmail sender ─────────────────────────────────────────────────────────────
// Uses direct REST calls instead of the googleapis package (too heavy for sandbox memory)

async function sendGmail(opts: {
  to: string;
  subject: string;
  html: string;
  clientId: string;
  clientSecret: string;
  refreshToken: string;
}): Promise<void> {
  // Exchange refresh token for a short-lived access token
  const tokenResp = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: opts.clientId,
      client_secret: opts.clientSecret,
      refresh_token: opts.refreshToken,
      grant_type: "refresh_token",
    }),
  });

  if (!tokenResp.ok) {
    const text = await tokenResp.text();
    throw new Error(`Gmail token refresh failed ${tokenResp.status}: ${text}`);
  }

  const { access_token } = (await tokenResp.json()) as { access_token: string };

  const raw = [
    `To: ${opts.to}`,
    `Subject: ${opts.subject}`,
    "MIME-Version: 1.0",
    "Content-Type: text/html; charset=utf-8",
    "",
    opts.html,
  ].join("\r\n");

  const sendResp = await fetch(
    "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${access_token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ raw: Buffer.from(raw).toString("base64url") }),
    }
  );

  if (!sendResp.ok) {
    const text = await sendResp.text();
    throw new Error(`Gmail send failed ${sendResp.status}: ${text}`);
  }
}

// ─── Markdown → HTML converter ───────────────────────────────────────────────

function formatInline(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\*(.+?)\*/g, "<em>$1</em>")
    .replace(/`(.+?)`/g, '<code style="background:#f1f5f9;padding:1px 5px;border-radius:3px;font-size:12px;font-family:monospace;">$1</code>');
}

function markdownToHtml(md: string): string {
  const lines = md.split("\n");
  const out: string[] = [];
  let listType = "";

  const closeList = () => {
    if (listType) {
      out.push(`</${listType}>`);
      listType = "";
    }
  };

  for (const line of lines) {
    if (line.startsWith("### ")) {
      closeList();
      out.push(`<h4 style="margin:14px 0 5px;color:#1e293b;font-size:14px;font-weight:700;">${formatInline(line.slice(4))}</h4>`);
      continue;
    }
    if (line.startsWith("## ")) {
      closeList();
      out.push(`<h3 style="margin:16px 0 6px;color:#1e293b;font-size:15px;font-weight:700;">${formatInline(line.slice(3))}</h3>`);
      continue;
    }
    if (line.startsWith("# ")) {
      closeList();
      out.push(`<h2 style="margin:16px 0 8px;color:#1e293b;font-size:17px;font-weight:700;">${formatInline(line.slice(2))}</h2>`);
      continue;
    }

    const bullet = line.match(/^[-*]\s+(.*)/);
    if (bullet) {
      if (listType !== "ul") {
        closeList();
        out.push('<ul style="margin:8px 0;padding-left:22px;">');
        listType = "ul";
      }
      out.push(`<li style="margin-bottom:6px;">${formatInline(bullet[1])}</li>`);
      continue;
    }

    const num = line.match(/^\d+\.\s+(.*)/);
    if (num) {
      if (listType !== "ol") {
        closeList();
        out.push('<ol style="margin:8px 0;padding-left:22px;">');
        listType = "ol";
      }
      out.push(`<li style="margin-bottom:6px;">${formatInline(num[1])}</li>`);
      continue;
    }

    if (line.trim() === "") {
      closeList();
      continue;
    }

    closeList();
    out.push(`<p style="margin:8px 0;line-height:1.7;">${formatInline(line)}</p>`);
  }

  closeList();
  return out.join("\n");
}

// ─── HTML email builder ───────────────────────────────────────────────────────

function section(
  color: string,
  labelHtml: string,
  content: string
): string {
  return `
    <table width="100%" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:12px;margin-bottom:16px;overflow:hidden;border:1px solid #e2e8f0;">
      <tr>
        <td style="background:${color};padding:13px 20px;">
          <span style="color:#ffffff;font-weight:700;font-size:15px;">${labelHtml}</span>
        </td>
      </tr>
      <tr>
        <td style="padding:18px 20px 14px;color:#374151;font-size:14px;line-height:1.7;">
          ${markdownToHtml(content)}
        </td>
      </tr>
    </table>`;
}

function buildEmailHtml(opts: {
  date: string;
  politics: NewsResult;
  business: NewsResult;
  economics: NewsResult;
  companies: NewsResult;
  global: NewsResult;
}): string {
  const allCitations = [
    ...opts.politics.citations,
    ...opts.business.citations,
    ...opts.economics.citations,
    ...opts.companies.citations,
    ...opts.global.citations,
  ];
  const uniqueCitations = [...new Set(allCitations)].slice(0, 20);

  const sourcesHtml = uniqueCitations.length
    ? uniqueCitations
        .map(
          (url, i) =>
            `<div style="margin-bottom:4px;"><span style="color:#94a3b8;font-size:11px;">${i + 1}.</span> <a href="${url}" style="color:#3b82f6;font-size:11px;text-decoration:none;word-break:break-all;">${url}</a></div>`
        )
        .join("\n")
    : '<p style="margin:0;color:#94a3b8;font-size:12px;">No citations returned.</p>';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1.0">
  <title>Daily News Brief</title>
</head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;">

  <!-- Header -->
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#0f172a;">
    <tr>
      <td align="center" style="padding:32px 20px 28px;">
        <p style="margin:0 0 6px;color:#64748b;font-size:11px;font-weight:600;letter-spacing:1.5px;text-transform:uppercase;">Your Morning Briefing</p>
        <h1 style="margin:0;color:#f8fafc;font-size:26px;font-weight:800;letter-spacing:-0.5px;">Daily News Brief</h1>
        <p style="margin:8px 0 0;color:#94a3b8;font-size:13px;">${opts.date}</p>
      </td>
    </tr>
  </table>

  <!-- Body -->
  <table width="100%" cellpadding="0" cellspacing="0">
    <tr>
      <td align="center" style="padding:20px 12px 32px;">
        <table width="100%" cellpadding="0" cellspacing="0" style="max-width:620px;">
          <tr>
            <td>

              ${section("#2563eb", "🔵&nbsp; US Politics <span style='font-size:11px;font-weight:400;color:#bfdbfe;margin-left:8px;'>Both perspectives</span>", opts.politics.answer)}
              ${section("#ea580c", "🟠&nbsp; Business", opts.business.answer)}
              ${section("#059669", "🟢&nbsp; Economics &amp; Finance", opts.economics.answer)}
              ${section("#7c3aed", "🟣&nbsp; Companies &amp; Industries", opts.companies.answer)}
              ${section("#475569", "🌐&nbsp; Global News", opts.global.answer)}

              <!-- Sources -->
              <table width="100%" cellpadding="0" cellspacing="0" style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;margin-bottom:20px;">
                <tr>
                  <td style="padding:14px 18px;">
                    <p style="margin:0 0 10px;color:#64748b;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.8px;">Sources</p>
                    ${sourcesHtml}
                  </td>
                </tr>
              </table>

              <!-- Footer -->
              <p style="margin:0;text-align:center;color:#94a3b8;font-size:11px;line-height:1.6;">
                Researched by Perplexity AI &bull; Scheduled by Trigger.dev
              </p>

            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>

</body>
</html>`;
}

// ─── Scheduled task ───────────────────────────────────────────────────────────

export const dailyNewsBrief = schedules.task({
  id: "daily-news-brief",
  // 7am MST (UTC-7) = 14:00 UTC | 8am MDT (UTC-6) = 14:00 UTC
  // Note: update to "0 13 * * *" during daylight saving (Mar–Nov) for exactly 7am MDT
  cron: "0 14 * * *",

  run: async () => {
    const perplexityKey = process.env.PERPLEXITY_API_KEY;
    if (!perplexityKey) throw new Error("PERPLEXITY_API_KEY is not set");

    const clientId = process.env.GMAIL_CLIENT_ID;
    if (!clientId) throw new Error("GMAIL_CLIENT_ID is not set");

    const clientSecret = process.env.GMAIL_CLIENT_SECRET;
    if (!clientSecret) throw new Error("GMAIL_CLIENT_SECRET is not set");

    const refreshToken = process.env.GMAIL_REFRESH_TOKEN;
    if (!refreshToken) throw new Error("GMAIL_REFRESH_TOKEN is not set");

    const recipientEmail = process.env.NEWS_RECIPIENT_EMAIL;
    if (!recipientEmail) throw new Error("NEWS_RECIPIENT_EMAIL is not set");

    const today = new Date().toLocaleDateString("en-US", {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
    });

    console.log(`Fetching news for ${today}...`);

    const [politics, business, economics, companies, global] = await Promise.all([
      searchPerplexity(
        `What are the top US political news stories from the past 24 hours? ` +
          `Provide key facts and present perspectives from both the conservative (Republican) ` +
          `and liberal (Democratic) viewpoints. Label each perspective clearly. Be specific and balanced. Today: ${today}`,
        perplexityKey
      ),
      searchPerplexity(
        `What are the biggest business news stories from the past 24 hours? ` +
          `Focus on major corporate announcements, earnings reports, mergers, acquisitions, ` +
          `and leadership changes at major companies. Include specific numbers where available. Today: ${today}`,
        perplexityKey
      ),
      searchPerplexity(
        `What are the most important economics and finance news from the past 24 hours? ` +
          `Cover US stock markets (key index moves), interest rates, Fed actions or statements, ` +
          `inflation data, jobs data, and major economic indicators. Today: ${today}`,
        perplexityKey
      ),
      searchPerplexity(
        `Which companies and industries are showing the strongest growth, momentum, or disruption today? ` +
          `Cover fastest-growing public companies, hot sectors (AI, biotech, energy, etc.), ` +
          `major IPOs, and emerging industry trends. Today: ${today}`,
        perplexityKey
      ),
      searchPerplexity(
        `What are the most significant global news stories outside the US from the past 24 hours? ` +
          `Cover international politics, armed conflicts, major trade developments, and geopolitical shifts. Today: ${today}`,
        perplexityKey
      ),
    ]);

    console.log("All 5 searches complete. Building email...");

    const html = buildEmailHtml({ date: today, politics, business, economics, companies, global });

    await sendGmail({
      to: recipientEmail,
      subject: `Daily News Brief — ${today}`,
      html,
      clientId,
      clientSecret,
      refreshToken,
    });

    console.log(`Email sent to ${recipientEmail}`);
    return { status: "sent", recipient: recipientEmail, date: today };
  },
});
