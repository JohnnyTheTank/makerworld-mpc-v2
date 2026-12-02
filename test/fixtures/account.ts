/** Sample answers of the account endpoints, shaped like the real ones (recorded 2026-12), with an invented account. */
import { creator, design, designHit, otherUser } from "./data.js";

export const TOKEN = "test-token-not-real";

export const myProfile = {
  uid: 3003,
  name: "Test Printer",
  handle: "testprinter",
  // The real answer carries the account's e-mail address. No tool may show it.
  account: "secret.person@example.com",
  avatar: "https://public-cdn.bblmw.com/avatar/3003/a.jpg",
  fanCount: 4,
  followCount: 9,
  likeCount: 21,
  collectionCount: 5,
  downloadCount: 300,
  myLikeCount: 37,
  favoritesCount: 3,
  defaultLicense: "BY-NC-SA",
  point: 1234,
  boost: 2,
  boostGained: 1,
  certificated: false,
  isOfficial: false,
  personal: { bio: "Prints on weekends.", links: [], userLevel: { level: 3 } },
  MWCount: { designCount: 2, myDesignPrintCount: 10, myInstancePrintCount: 4 },
};

export const messageCount = {
  total: 7,
  unreadTotal: 7,
  commentCount: 3,
  designCount: 2,
  systemCount: 2,
  noticeCount: 0,
  messageCount: 0,
};

export const likes = {
  total: 37,
  hiddenCnt: 0,
  hits: [designHit(40146, "Benchy Test Boat", { license: "BY-ND" }), designHit(777, "Cable Clip")],
};

export const collections = {
  total: 2,
  default: { id: 500, title: "Default", status: 2, isDefault: true, designCnt: 12 },
  hits: [
    { id: 500, title: "Default", status: 2, isDefault: true, designCnt: 12 },
    { id: 501, title: "Workshop", status: 1, isDefault: false, designCnt: 3 },
  ],
  download: null,
  printLater: null,
};

export const history = { total: 1, hits: [{ design: designHit(888, "Headphone Stand") }] };
export const followingFeed = { total: 1, hits: [designHit(999, "New From A Followed Creator")] };
export const published = {
  total: 1,
  hits: [designHit(4242, "My Own Bracket", { designCreator: myProfile })],
};
export const drafts = { total: 1, hits: [designHit(4343, "Unfinished Idea", { designCreator: myProfile })] };
export const printProfiles = { total: 1, hits: [design.instances[2]] };

export const ratings = {
  total: 2,
  hits: [
    {
      id: 9001,
      status: 1,
      score: 0,
      content: "",
      designId: 40146,
      instanceId: 109644,
      design: { id: 40146, title: "Benchy Test Boat" },
      instance: { id: 109644, title: "14min44s, PLA Basic, A1" },
      successPrinted: false,
      userCanRating: true,
      createTime: "2026-11-20T08:00:00Z",
    },
    {
      id: 9002,
      status: 1,
      score: 4,
      content: "Printed fine.",
      designId: 777,
      instanceId: 7001,
      design: { id: 777, title: "Cable Clip" },
      instance: { id: 7001, title: "0.4 nozzle" },
      successPrinted: true,
      userCanRating: true,
      latestEditTime: "2026-11-21T08:00:00Z",
      createTime: "2026-11-20T08:00:00Z",
    },
  ],
};

export { creator, otherUser };
