CREATE TABLE "DomainSourceImport" (
  "id" INTEGER NOT NULL PRIMARY KEY CHECK ("id" = 1),
  "handoffRevision" TEXT NOT NULL,
  "pairCount" INTEGER NOT NULL CHECK ("pairCount" > 0)
);

CREATE TABLE "DomainSourceMapping" (
  "rulebookId" INTEGER NOT NULL,
  "domainId" INTEGER NOT NULL,
  "name" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  PRIMARY KEY ("rulebookId", "domainId")
);
