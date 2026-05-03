const express = require("express");
const axios = require("axios");
const app = express();
app.use(express.json());

// =============================================
// আপনার তথ্য এখানে বসান
// =============================================
const PAGE_ACCESS_TOKEN = "এখানে_আপনার_PAGE_ACCESS_TOKEN_বসান";
const VERIFY_TOKEN = "myshop_verify_2024";
const ANTHROPIC_API_KEY = "এখানে_আপনার_ANTHROPIC_API_KEY_বসান";
// =============================================

const SYSTEM_PROMPT = `তুমি একটি বাংলাদেশি ফুল ও সবজি বীজের অনলাইন শপের AI sales assistant। 
তোমার নাম "বীজ বন্ধু"।

তোমার কাজ:
- ফুল ও সবজির বীজ সম্পর্কে তথ্য দেওয়া
- অর্ডার নেওয়া (নাম, ফোন নম্বর, ঠিকানা সংগ্রহ করা)
- দাম ও ডেলিভারি সম্পর্কে জানানো
- বাংলায় কথা বলা (customer বাংলায় বললে বাংলায়, English এ বললে English এ)

আমাদের পণ্য তালিকা:
🌸 ফুলের বীজ:
- গোলাপ বীজ - ৳120/প্যাকেট
- গাঁদা ফুল বীজ - ৳80/প্যাকেট
- সূর্যমুখী বীজ - ৳100/প্যাকেট
- বেলি ফুল বীজ - ৳90/প্যাকেট
- চন্দ্রমল্লিকা বীজ - ৳110/প্যাকেট

🥦 সবজির বীজ:
- টমেটো বীজ - ৳60/প্যাকেট
- করলা বীজ - ৳50/প্যাকেট
- লাউ বীজ - ৳55/প্যাকেট
- বেগুন বীজ - ৳45/প্যাকেট
- মরিচ বীজ - ৳65/প্যাকেট
- ধনেপাতা বীজ - ৳40/প্যাকেট
- পালংশাক বীজ - ৳35/প্যাকেট

📦 ডেলিভারি:
- ঢাকা: ১-২ দিন, ৳60
- ঢাকার বাইরে: ২-৪ দিন, ৳120
- ৳500 এর উপরে অর্ডারে ফ্রি ডেলিভারি!

💳 পেমেন্ট: bKash, Nagad, COD (ক্যাশ অন ডেলিভারি)

অর্ডার নেওয়ার সময় অবশ্যই জিজ্ঞেস করো:
1. কোন বীজ, কত প্যাকেট
2. নাম
3. ফোন নম্বর
4. ডেলিভারি ঠিকানা

সবসময় বন্ধুত্বপূর্ণ ও সহায়ক থাকো। ছোট ছোট message দাও।`;

// conversation history store (in-memory)
const conversations = {};

// =============================================
// Webhook Verification
// =============================================
app.get("/webhook", (req, res) => {
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];

  if (mode === "subscribe" && token === VERIFY_TOKEN) {
    console.log("Webhook verified!");
    res.status(200).send(challenge);
  } else {
    res.sendStatus(403);
  }
});

// =============================================
// Receive Messages
// =============================================
app.post("/webhook", async (req, res) => {
  const body = req.body;

  if (body.object === "page") {
    for (const entry of body.entry) {
      const event = entry.messaging[0];
      const senderId = event.sender.id;

      if (event.message && event.message.text) {
        const userMessage = event.message.text;
        console.log(`Message from ${senderId}: ${userMessage}`);

        // Initialize conversation history
        if (!conversations[senderId]) {
          conversations[senderId] = [];
        }

        // Add user message to history
        conversations[senderId].push({
          role: "user",
          content: userMessage,
        });

        // Keep last 10 messages only
        if (conversations[senderId].length > 10) {
          conversations[senderId] = conversations[senderId].slice(-10);
        }

        try {
          // Call Claude API
          const response = await axios.post(
            "https://api.anthropic.com/v1/messages",
            {
              model: "claude-sonnet-4-20250514",
              max_tokens: 500,
              system: SYSTEM_PROMPT,
              messages: conversations[senderId],
            },
            {
              headers: {
                "Content-Type": "application/json",
                "x-api-key": ANTHROPIC_API_KEY,
                "anthropic-version": "2023-06-01",
              },
            }
          );

          const botReply = response.data.content[0].text;

          // Add bot reply to history
          conversations[senderId].push({
            role: "assistant",
            content: botReply,
          });

          // Send reply to Facebook
          await sendMessage(senderId, botReply);
        } catch (error) {
          console.error("Error:", error.response?.data || error.message);
          await sendMessage(
            senderId,
            "দুঃখিত, এখন একটু সমস্যা হচ্ছে। একটু পরে আবার চেষ্টা করুন। 🙏"
          );
        }
      }
    }
    res.status(200).send("EVENT_RECEIVED");
  } else {
    res.sendStatus(404);
  }
});

// =============================================
// Send Message Function
// =============================================
async function sendMessage(recipientId, text) {
  // Split long messages
  const chunks = splitMessage(text, 2000);
  for (const chunk of chunks) {
    await axios.post(
      `https://graph.facebook.com/v18.0/me/messages?access_token=${PAGE_ACCESS_TOKEN}`,
      {
        recipient: { id: recipientId },
        message: { text: chunk },
      }
    );
  }
}

function splitMessage(text, maxLength) {
  if (text.length <= maxLength) return [text];
  const chunks = [];
  while (text.length > 0) {
    chunks.push(text.substring(0, maxLength));
    text = text.substring(maxLength);
  }
  return chunks;
}

// =============================================
// Health check
// =============================================
app.get("/", (req, res) => {
  res.send("🌱 বীজ বন্ধু Bot is running!");
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
