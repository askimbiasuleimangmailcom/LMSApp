const express = require('express');
const { GoogleGenAI } = require('@google/genai');
const { protect } = require('../middleware/authMiddleware');
const Workbook = require('../models/Workbook');
const SchoolCustomTable = require('../models/SchoolCustomTable');

const router = express.Router();
router.use(protect);

router.post('/', async (req, res, next) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      return res.status(503).json({ message: 'Kimbi (Gemini) API key is not configured' });
    }
    const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
    if (!prompt || prompt.length > 4000) return res.status(400).json({ message: 'Provide a spreadsheet prompt up to 4000 characters' });
    if (req.body?.workbookId) {
      const workbook = await Workbook.findById(req.body.workbookId).lean();
      if (workbook) {
        const userId = req.user._id.toString();
        const owner = workbook.ownerId.toString() === userId;
        const collaborator = (workbook.collaborators || []).find((item) => item.userId.toString() === userId);
        if (!owner && !collaborator) return res.status(403).json({ message: 'You do not have access to this workbook' });
      } else {
        const customTable = await SchoolCustomTable.findById(req.body.workbookId).lean();
        if (!customTable) return res.status(404).json({ message: 'Workbook not found' });
        if (!['admin', 'superadmin'].includes(req.user.role)) {
          return res.status(403).json({ message: 'Only administrators can use Kimbi spreadsheet actions' });
        }
      }
    }

    const context = req.body?.context && typeof req.body.context === 'object' ? req.body.context : {};
    const systemInstruction = [
      'You are the Kimbi embedded spreadsheet assistant powered by Gemini.',
      'Return only strict JSON with this shape:',
      '{"message":"brief explanation","actions":[{"type":"setRange","range":"A1:B3","values":[["text"]]},{"type":"addRow"},{"type":"addColumn"},{"type":"clearRange","range":"A1:B3"},{"type":"sort","range":"A1:B10","column":0,"direction":"asc"},{"type":"cleanData","operations":["trim","titleCase","dateFormat","removeDuplicates"],"range":"A1:D25"},{"type":"conditionalFormat","range":"A1:A25","rule":{"type":"greaterThan","value":100,"style":{"backgroundColor":"#dcfce7","bold":true}}},{"type":"chart","chartType":"bar","range":"A1:B25","title":"Chart title"},{"type":"pivot","range":"A1:D25","rows":["A"],"columns":[],"values":[{"column":"D","aggregation":"sum"}],"filters":[]},{"type":"formulaFill","range":"C2:C25","formula":"=SUM(A2:B2)"}]}',
      'Do not return markdown or comments.',
      'When asked to create a table, return one setRange action containing a header row followed by the requested rows. Start at A1 unless the user specifies another range. Keep the table within 100 rows, 50 columns, and 5,000 cells; do not invent personal or sensitive records.',
    ].join('\n');
    const client = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
    const response = await client.models.generateContent({
      model: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
      contents: `Prompt: ${prompt}\nSpreadsheet context: ${JSON.stringify(context).slice(0, 16000)}`,
      config: {
        httpOptions: { timeout: 90000 },
        maxOutputTokens: 1800,
        systemInstruction,
        responseMimeType: 'application/json',
      },
    });
    const raw = response.text || '{"message":"No response","actions":[]}';
    let payload;
    try {
      payload = JSON.parse(raw);
    } catch {
      return res.status(502).json({ message: 'The AI provider returned invalid structured JSON' });
    }
    if (!payload || !Array.isArray(payload.actions) || typeof payload.message !== 'string') {
      return res.status(502).json({ message: 'The AI provider returned an invalid spreadsheet action payload' });
    }
    res.json(payload);
  } catch (error) {
    next(error);
  }
});

module.exports = router;
