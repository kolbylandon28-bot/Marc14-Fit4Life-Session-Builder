/* Public half of the alert key; the private half never leaves the server. */
module.exports = function pushConfig(request, response) {
  response.setHeader("Cache-Control", "no-store");
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  const publicKey = process.env.VAPID_PUBLIC_KEY || "";
  if (!publicKey) return response.status(503).json({ configured: false });
  return response.status(200).json({ configured: true, publicKey });
};
