-- «+1»: гость может прийти с одним спутником
ALTER TABLE "Guest" ADD COLUMN "plusOneAllowed" BOOLEAN NOT NULL DEFAULT false;
