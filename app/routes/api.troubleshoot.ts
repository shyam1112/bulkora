import { json, type ActionFunctionArgs } from "@remix-run/node";
import { authenticate } from "~/shopify.server";
import nodemailer from "nodemailer";

export async function action({ request }: ActionFunctionArgs) {
  await authenticate.admin(request);

  if (request.method !== "POST") {
    return json({ error: "Method not allowed" }, { status: 405 });
  }

  try {
    const { name, email, issueType, message } = await request.json();

    if (!name || !email || !issueType || !message) {
      return json({ error: "All fields are required" }, { status: 400 });
    }

    const transporter = nodemailer.createTransport({
      service: "gmail",
      auth: {
        user: process.env.GMAIL_USER,
        pass: process.env.GMAIL_APP_PASSWORD,
      },
    });

    await transporter.sendMail({
      from: process.env.GMAIL_USER,
      to: "shyamsardhara1112@gmail.com",
      replyTo: email,
      subject: `[Bulkora Troubleshoot] ${issueType} - from ${name}`,
      text: [
        `Name: ${name}`,
        `Email: ${email}`,
        `Issue Type: ${issueType}`,
        ``,
        `Message:`,
        message,
      ].join("\n"),
      html: `
        <h2>Troubleshoot Request</h2>
        <p><strong>Name:</strong> ${name}</p>
        <p><strong>Email:</strong> ${email}</p>
        <p><strong>Issue Type:</strong> ${issueType}</p>
        <hr />
        <p><strong>Message:</strong></p>
        <p>${message.replace(/\n/g, "<br />")}</p>
      `,
    });

    return json({ success: true });
  } catch (error) {
    console.error("[Troubleshoot] Failed to send email:", error);
    const msg =
      error instanceof Error ? error.message : "Failed to send message";
    return json({ error: msg }, { status: 500 });
  }
}
