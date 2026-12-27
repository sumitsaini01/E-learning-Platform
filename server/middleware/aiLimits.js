// Limits for the routes that call the AI service. Change the numbers here.
import fs from "fs";

// Per user, per 24 hours. Counts are kept in memory and reset on restart.
const DAILY_LIMITS = {
  generate: 15, // all AI generation routes share this
  mockAnswer: 40, // mock interview answer evaluations
};

// Maximum characters per text field.
export const MAX_LENGTH = {
  title: 150,
  category: 100,
  level: 30,
  targetAudience: 300,
  topic: 200,
  difficulty: 30,
  careerGoal: 300,
  targetRole: 100,
  targetCompany: 100,
  currentLevel: 30,
  knownSkills: 1000,
  timeCommitment: 100,
  goal: 300,
  answer: 4000,
};

export const MAX_RESUME_TEXT_LENGTH = 30000;

// Allowed ranges for number fields.
const RANGES = {
  questionCount: { min: 1, max: 20, integer: true },
  durationDays: { min: 1, max: 180, integer: true },
  hoursPerDay: { min: 0.5, max: 12 },
};

const reject = (req, res, status, message) => {
  // A resume may already be on disk; do not keep it.
  if (req.file) fs.unlink(req.file.path, () => {});

  return res.status(status).json({ success: false, message });
};

// Checks size and type only. Controllers still check required fields.
export const validateAiInput =
  (...fields) =>
  (req, res, next) => {
    for (const field of fields) {
      const value = req.body?.[field];

      if (value === undefined || value === null || value === "") continue;

      const range = RANGES[field];

      if (range) {
        const number = Number(value);

        if (
          !(number >= range.min && number <= range.max) ||
          (range.integer && !Number.isInteger(number))
        ) {
          return reject(
            req,
            res,
            400,
            `${field} must be ${range.integer ? "a whole number " : ""}from ${range.min} to ${range.max}.`,
          );
        }
      } else if (typeof value !== "string") {
        return reject(req, res, 400, `${field} must be text.`);
      } else if (value.length > MAX_LENGTH[field]) {
        return reject(
          req,
          res,
          400,
          `${field} must be ${MAX_LENGTH[field]} characters or fewer.`,
        );
      }
    }

    return next();
  };

const DAY = 24 * 60 * 60 * 1000;
const usage = new Map();

const dailyLimit = (bucket) => (req, res, next) => {
  const max = DAILY_LIMITS[bucket];
  const key = `${bucket}:${req.user._id}`;
  const now = Date.now();
  let entry = usage.get(key);

  if (!entry || now >= entry.resetAt) {
    entry = { count: 0, resetAt: now + DAY };
    usage.set(key, entry);
  }

  if (entry.count >= max) {
    const hours = Math.ceil((entry.resetAt - now) / (60 * 60 * 1000));
    res.set("Retry-After", String(Math.ceil((entry.resetAt - now) / 1000)));

    return reject(
      req,
      res,
      429,
      `Daily AI limit reached (${max} requests). Try again in about ${hours} hour(s).`,
    );
  }

  entry.count += 1;

  // Requests rejected with a 4xx did not get an AI result, so give them back.
  res.on("finish", () => {
    if (res.statusCode >= 400 && res.statusCode < 500) entry.count -= 1;
  });

  return next();
};

export const aiDailyLimit = dailyLimit("generate");
export const mockAnswerDailyLimit = dailyLimit("mockAnswer");
