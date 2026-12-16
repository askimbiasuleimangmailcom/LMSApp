const jwt = require('jsonwebtoken');
const User = require('../models/User');

const loadTwoFactorContext = async (req, res, next) => {
  try {
    const bearerToken = req.headers.authorization?.startsWith('Bearer ')
      ? req.headers.authorization.slice(7)
      : '';
    const token = req.body?.challengeToken || bearerToken;
    if (!token || !process.env.JWT_SECRET) {
      return res.status(401).json({ message: 'A valid authentication token is required' });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const purpose = decoded.purpose || 'authenticated';
    if (!['authenticated', 'two_factor_login', 'two_factor_setup'].includes(purpose)) {
      return res.status(401).json({ message: 'Invalid two-factor challenge' });
    }

    const user = await User.findById(decoded.id).select(
      '+twoFactorTotpSecret +twoFactorPendingTotpSecret +twoFactorLastTotpStep ' +
      '+twoFactorEmailCodeHash +twoFactorEmailCodeExpiresAt +twoFactorEmailCodePurpose ' +
      '+twoFactorEmailCodeAttempts +twoFactorEmailLastSentAt +twoFactorChallengeId ' +
      '+twoFactorChallengeAttempts +twoFactorChallengePurpose +twoFactorChallengeExpiresAt'
    );
    if (!user || !user.isActive) {
      return res.status(401).json({ message: 'This account is unavailable' });
    }

    if (purpose !== 'authenticated' &&
        (decoded.jti !== user.twoFactorChallengeId ||
         user.twoFactorChallengePurpose !== purpose.slice('two_factor_'.length) ||
         user.twoFactorChallengeAttempts >= 5 ||
         !user.twoFactorChallengeExpiresAt ||
         user.twoFactorChallengeExpiresAt <= new Date())) {
      return res.status(401).json({ message: 'This two-factor challenge has expired or was already used' });
    }

    req.twoFactorUser = user;
    req.twoFactorPurpose = purpose;
    req.twoFactorToken = token;
    next();
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({ message: 'This two-factor challenge expired. Start a new sign-in.' });
    }
    if (error.name === 'JsonWebTokenError') {
      return res.status(401).json({ message: 'This two-factor challenge token is invalid. Start a new sign-in.' });
    }
    next(error);
  }
};

module.exports = loadTwoFactorContext;
