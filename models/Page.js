// Pages, businesses and articles members create on our-stuff.ca: our-stuff.ca/pages/<slug>,
// our-stuff.ca/business/<slug> and our-stuff.ca/articles/<slug>. A page shows one of the owner's Flash2 movies or a page they
// built in the Magic Cat Engine editor; businesses also have an info card, a contact form
// and a spot in the /business directory. Members can follow either.
const { mongoose } = require('../db/mongoose');
const ObjectId = mongoose.Schema.Types.ObjectId;

const pageSchema = new mongoose.Schema({
  kind:    { type: String, enum: ['page', 'business', 'article', 'game', 'post'], required: true },
  slug:    { type: String, required: true, lowercase: true, trim: true },
  name:    { type: String, required: true, trim: true },
  ownerId: { type: ObjectId, ref: 'User', required: true, index: true },
  content: {
    source:    { type: String, enum: ['none', 'flash', 'project'], default: 'none' },
    movieId:   ObjectId,   // a FlashMovie of the owner's
    phoneMovieId: ObjectId, // optional portrait FlashMovie shown instead on phones
    app:       String,     // movieId is an app the AI wrote (lib/appBuilder.js): its shape, 'tall' or 'wide'; it plays in /apps/<id>/run
    phoneApp:  String,     // and the same for phoneMovieId
    projectId: ObjectId,   // a Magic Cat Engine project of the owner's
  },
  info: {                  // description for every page; the rest is the business info card
    description: String,
    category:    String,
    address:     String,
    phone:       String,
    website:     String,
    email:       String,
    logo:        String,
    hours:       [{ _id: false, day: Number, open: String, close: String, closed: Boolean }], // day 0 = Monday
  },
  spend:        mongoose.Schema.Types.Mixed, // what making it used up: { src: admin|plan|free|bought, kind, id } (lib/plans.js)
  unpaid:       Boolean,             // (from when pages were paid for after they were made: seen by their owner only)
  paidAt:       Date,
  payment:      mongoose.Schema.Types.Mixed,
  aiPrompt:     String, // the last description given to "Build it with AI", so a rebuild starts from it
  aiMedia:      mongoose.Schema.Types.Mixed, // and its attachments: { style, images: [], audio: [], video: [] }
  // articles (kind 'article', our-stuff.ca/articles/<slug>): the writer's own words and pictures, and
  // how the AI laid them out (lib/articleMovie.js) — { text, dek, images: [{ url, name, w, h, caption }], cover, layout, words }
  article:      mongoose.Schema.Types.Mixed,
  // games (kind 'game', our-stuff.ca/games/<slug>): made by the AI as Flash2 movies (lib/gameBuilder.js) —
  // { prompt, status: building|ready|failed, step, error, spec, prev, prevMovie, changes: [{ request, at }] }
  game:         mongoose.Schema.Types.Mixed,
  // posts (kind 'post', our-stuff.ca/posts/<id>, lib/posts.js): { text, words, media: [{ type, url, w, h }], editedAt }
  post:         mongoose.Schema.Types.Mixed,
  tags:         { type: [String], default: undefined }, // hashtags found in its words (lib/tags.js)
  followers:    { type: Number, default: 0 },
  likes:        { type: Number, default: 0 }, // lib/likes.js
  comments:     { type: Number, default: 0 }, // posts: lib/comments.js
  views:        { type: Number, default: 0 },
  hidden:       { type: Boolean, default: false }, // removed by moderators
  hiddenReason: String,
  hiddenBy:     String,
}, { timestamps: true });
pageSchema.index({ kind: 1, slug: 1 }, { unique: true });
pageSchema.index({ kind: 1, 'info.category': 1 });
pageSchema.index({ tags: 1, createdAt: -1 });

const followSchema = new mongoose.Schema({
  pageId: { type: ObjectId, ref: 'Page', required: true },
  userId: { type: ObjectId, ref: 'User', required: true, index: true },
}, { timestamps: true });
followSchema.index({ pageId: 1, userId: 1 }, { unique: true });

module.exports = {
  Page:       mongoose.models.Page || mongoose.model('Page', pageSchema),
  PageFollow: mongoose.models.PageFollow || mongoose.model('PageFollow', followSchema),
};
