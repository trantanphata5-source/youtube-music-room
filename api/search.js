const YouTube = require('youtube-sr').default;

module.exports = async (req, res) => {
  // Cho phép CORS để Frontend từ bất kỳ tên miền nào (hoặc localhost) có thể gọi tìm kiếm
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const query = req.query.q;
  if (!query) {
    return res.json([]);
  }

  try {
    const results = await YouTube.search(query, { limit: 5, type: 'video' });
    res.json(results.map(v => ({
      videoId: v.id,
      title: v.title,
      thumbnail: v.thumbnail?.url || '',
      duration: v.durationFormatted || '',
      channel: v.channel?.name || ''
    })));
  } catch (err) {
    console.error('Search API error:', err.message);
    res.json([]);
  }
};
