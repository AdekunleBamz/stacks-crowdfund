import { Cl, ClarityType } from "@stacks/transactions";
import { describe, expect, it, beforeEach } from "vitest";

const accounts = simnet.getAccounts();
const deployer = accounts.get("deployer")!;
const user1 = accounts.get("wallet_1")!;
const user2 = accounts.get("wallet_2")!;
const user3 = accounts.get("wallet_3")!;

describe("ClarityFund Crowdfunding Contract", () => {
  it("should initialize with zero campaigns", () => {
    const campaignCount = simnet.callReadOnlyFn(
      "clarity-fund-contract",
      "get-campaign-count",
      [],
      deployer
    );

    expect(campaignCount.result).toBeUint(0);
  });

  describe("Campaign Creation", () => {
    it("should create a campaign successfully", () => {
      const goal = 1000000; // 1 STX in microSTX
      const duration = 100; // 100 blocks
      const title = "Test Campaign";
      const description = "This is a test crowdfunding campaign";

      const result = simnet.callPublicFn(
        "clarity-fund-contract",
        "create-campaign",
        [
          Cl.uint(goal),
          Cl.uint(duration),
          Cl.stringAscii(title),
          Cl.stringUtf8(description),
        ],
        deployer
      );

      expect(result.result).toBeOk(Cl.uint(1)); // First campaign ID should be 1

      // Check campaign was created
      const campaign = simnet.callReadOnlyFn(
        "clarity-fund-contract",
        "get-campaign",
        [Cl.uint(1)],
        deployer
      );

      expect(campaign.result).toBeSome(
        Cl.tuple({
          creator: Cl.principal(deployer),
          goal: Cl.uint(goal),
          deadline: Cl.uint(100), // Current block (0) + duration (100)
          "total-pledged": Cl.uint(0),
          claimed: Cl.bool(false),
          title: Cl.stringAscii(title),
          description: Cl.stringUtf8(description),
        })
      );

      // Check campaign counter incremented
      const campaignCount = simnet.callReadOnlyFn(
        "clarity-fund-contract",
        "get-campaign-count",
        [],
        deployer
      );

      expect(campaignCount.result).toBeUint(1);
    });

    it("should reject campaign with zero goal", () => {
      const result = simnet.callPublicFn(
        "clarity-fund-contract",
        "create-campaign",
        [
          Cl.uint(0), // Invalid goal
          Cl.uint(100),
          Cl.stringAscii("Test"),
          Cl.stringUtf8("Description"),
        ],
        deployer
      );

      expect(result.result).toBeErr(Cl.uint(108)); // ERR_INVALID_GOAL
    });

    it("should reject campaign with zero duration", () => {
      const result = simnet.callPublicFn(
        "clarity-fund-contract",
        "create-campaign",
        [
          Cl.uint(1000000),
          Cl.uint(0), // Invalid duration
          Cl.stringAscii("Test"),
          Cl.stringUtf8("Description"),
        ],
        deployer
      );

      expect(result.result).toBeErr(Cl.uint(109)); // ERR_INVALID_DEADLINE
    });
  });

  describe("Pledging", () => {
    beforeEach(() => {
      // Create a test campaign
      simnet.callPublicFn(
        "clarity-fund-contract",
        "create-campaign",
        [
          Cl.uint(2000000), // 2 STX goal
          Cl.uint(100),
          Cl.stringAscii("Test Campaign"),
          Cl.stringUtf8("Test Description"),
        ],
        deployer
      );
    });

    it("should accept pledge successfully", () => {
      const pledgeAmount = 500000; // 0.5 STX

      const result = simnet.callPublicFn(
        "clarity-fund-contract",
        "pledge",
        [Cl.uint(1), Cl.uint(pledgeAmount)],
        user1
      );

      expect(result.result).toBeOk(Cl.bool(true));

      // Check pledge was recorded
      const pledge = simnet.callReadOnlyFn(
        "clarity-fund-contract",
        "get-pledge",
        [Cl.principal(user1), Cl.uint(1)],
        deployer
      );

      expect(pledge.result).toBeSome(
        Cl.tuple({
          amount: Cl.uint(pledgeAmount),
          refunded: Cl.bool(false),
        })
      );

      // Check campaign total updated
      const campaign = simnet.callReadOnlyFn(
        "clarity-fund-contract",
        "get-campaign",
        [Cl.uint(1)],
        deployer
      );

      expect(campaign.result).toBeSome(
        expect.objectContaining({
          "total-pledged": Cl.uint(pledgeAmount),
        })
      );
    });

    it("should allow multiple pledges from same backer", () => {
      // First pledge
      simnet.callPublicFn(
        "clarity-fund-contract",
        "pledge",
        [Cl.uint(1), Cl.uint(300000)],
        user1
      );

      // Second pledge
      const result = simnet.callPublicFn(
        "clarity-fund-contract",
        "pledge",
        [Cl.uint(1), Cl.uint(200000)],
        user1
      );

      expect(result.result).toBeOk(Cl.bool(true));

      // Check total pledge amount
      const pledge = simnet.callReadOnlyFn(
        "clarity-fund-contract",
        "get-pledge",
        [Cl.principal(user1), Cl.uint(1)],
        deployer
      );

      expect(pledge.result).toBeSome(
        Cl.tuple({
          amount: Cl.uint(500000), // 300000 + 200000
          refunded: Cl.bool(false),
        })
      );

      // Check campaign total
      const campaign = simnet.callReadOnlyFn(
        "clarity-fund-contract",
        "get-campaign",
        [Cl.uint(1)],
        deployer
      );

      expect(campaign.result).toBeSome(
        expect.objectContaining({
          "total-pledged": Cl.uint(500000),
        })
      );
    });

    it("should reject pledge with zero amount", () => {
      const result = simnet.callPublicFn(
        "clarity-fund-contract",
        "pledge",
        [Cl.uint(1), Cl.uint(0)],
        user1
      );

      expect(result.result).toBeErr(Cl.uint(106)); // ERR_INVALID_AMOUNT
    });

    it("should reject pledge to non-existent campaign", () => {
      const result = simnet.callPublicFn(
        "clarity-fund-contract",
        "pledge",
        [Cl.uint(999), Cl.uint(500000)],
        user1
      );

      expect(result.result).toBeErr(Cl.uint(101)); // ERR_CAMPAIGN_NOT_FOUND
    });
  });

  describe("Fund Claims and Refunds", () => {
    beforeEach(() => {
      // Create a test campaign with 2 STX goal
      simnet.callPublicFn(
        "clarity-fund-contract",
        "create-campaign",
        [
          Cl.uint(2000000),
          Cl.uint(5), // Short duration for testing
          Cl.stringAscii("Test Campaign"),
          Cl.stringUtf8("Test Description"),
        ],
        deployer
      );
    });

    it("should allow creator to claim funds when goal is met", () => {
      // Fund the campaign to meet goal
      simnet.callPublicFn(
        "clarity-fund-contract",
        "pledge",
        [Cl.uint(1), Cl.uint(1000000)],
        user1
      );

      simnet.callPublicFn(
        "clarity-fund-contract",
        "pledge",
        [Cl.uint(1), Cl.uint(1000000)],
        user2
      );

      // Fast forward past deadline
      simnet.mineEmptyBlocks(10);

      // Creator claims funds
      const claimResult = simnet.callPublicFn(
        "clarity-fund-contract",
        "claim-funds",
        [Cl.uint(1)],
        deployer // Creator
      );

      expect(claimResult.result).toBeOk(Cl.uint(2000000)); // Full amount

      // Check campaign marked as claimed
      const campaign = simnet.callReadOnlyFn(
        "clarity-fund-contract",
        "get-campaign",
        [Cl.uint(1)],
        deployer
      );

      expect(campaign.result).toBeSome(
        expect.objectContaining({
          claimed: Cl.bool(true),
        })
      );
    });

    it("should reject claim when goal not met", () => {
      // Only pledge partial amount
      simnet.callPublicFn(
        "clarity-fund-contract",
        "pledge",
        [Cl.uint(1), Cl.uint(500000)],
        user1
      );

      // Fast forward past deadline
      simnet.mineEmptyBlocks(10);

      // Creator tries to claim
      const claimResult = simnet.callPublicFn(
        "clarity-fund-contract",
        "claim-funds",
        [Cl.uint(1)],
        deployer
      );

      expect(claimResult.result).toBeErr(Cl.uint(104)); // ERR_GOAL_NOT_MET
    });

    it("should reject claim before deadline", () => {
      // Fund the campaign
      simnet.callPublicFn(
        "clarity-fund-contract",
        "pledge",
        [Cl.uint(1), Cl.uint(2000000)],
        user1
      );

      // Try to claim before deadline
      const claimResult = simnet.callPublicFn(
        "clarity-fund-contract",
        "claim-funds",
        [Cl.uint(1)],
        deployer
      );

      expect(claimResult.result).toBeErr(Cl.uint(103)); // ERR_CAMPAIGN_ACTIVE
    });

    it("should reject claim by non-creator", () => {
      // Fund the campaign
      simnet.callPublicFn(
        "clarity-fund-contract",
        "pledge",
        [Cl.uint(1), Cl.uint(2000000)],
        user1
      );

      // Fast forward past deadline
      simnet.mineEmptyBlocks(10);

      // Non-creator tries to claim
      const claimResult = simnet.callPublicFn(
        "clarity-fund-contract",
        "claim-funds",
        [Cl.uint(1)],
        user1 // Not the creator
      );

      expect(claimResult.result).toBeErr(Cl.uint(100)); // ERR_UNAUTHORIZED
    });

    it("should allow backers to claim refunds when goal not met", () => {
      // Pledge some funds
      simnet.callPublicFn(
        "clarity-fund-contract",
        "pledge",
        [Cl.uint(1), Cl.uint(500000)],
        user1
      );

      // Fast forward past deadline without meeting goal
      simnet.mineEmptyBlocks(10);

      // Backer claims refund
      const refundResult = simnet.callPublicFn(
        "clarity-fund-contract",
        "claim-refund",
        [Cl.uint(1)],
        user1
      );

      expect(refundResult.result).toBeOk(Cl.uint(500000));

      // Check pledge marked as refunded
      const pledge = simnet.callReadOnlyFn(
        "clarity-fund-contract",
        "get-pledge",
        [Cl.principal(user1), Cl.uint(1)],
        deployer
      );

      expect(pledge.result).toBeSome(
        Cl.tuple({
          amount: Cl.uint(500000),
          refunded: Cl.bool(true),
        })
      );
    });

    it("should reject refund claim when goal was met", () => {
      // Meet the goal
      simnet.callPublicFn(
        "clarity-fund-contract",
        "pledge",
        [Cl.uint(1), Cl.uint(2000000)],
        user1
      );

      // Fast forward past deadline
      simnet.mineEmptyBlocks(10);

      // Try to claim refund
      const refundResult = simnet.callPublicFn(
        "clarity-fund-contract",
        "claim-refund",
        [Cl.uint(1)],
        user1
      );

      expect(refundResult.result).toBeErr(Cl.uint(105)); // ERR_GOAL_ALREADY_MET
    });

    it("should reject refund claim before deadline", () => {
      // Pledge funds
      simnet.callPublicFn(
        "clarity-fund-contract",
        "pledge",
        [Cl.uint(1), Cl.uint(500000)],
        user1
      );

      // Try to claim refund before deadline
      const refundResult = simnet.callPublicFn(
        "clarity-fund-contract",
        "claim-refund",
        [Cl.uint(1)],
        user1
      );

      expect(refundResult.result).toBeErr(Cl.uint(103)); // ERR_CAMPAIGN_ACTIVE
    });

    it("should reject refund claim for non-backer", () => {
      // Pledge funds from user1
      simnet.callPublicFn(
        "clarity-fund-contract",
        "pledge",
        [Cl.uint(1), Cl.uint(500000)],
        user1
      );

      // Fast forward past deadline
      simnet.mineEmptyBlocks(10);

      // user2 (who didn't pledge) tries to claim refund
      const refundResult = simnet.callPublicFn(
        "clarity-fund-contract",
        "claim-refund",
        [Cl.uint(1)],
        user2
      );

      expect(refundResult.result).toBeErr(Cl.uint(107)); // ERR_NO_PLEDGE_FOUND
    });
  });

  describe("Read-Only Functions", () => {
    beforeEach(() => {
      // Create a test campaign
      simnet.callPublicFn(
        "clarity-fund-contract",
        "create-campaign",
        [
          Cl.uint(2000000),
          Cl.uint(10),
          Cl.stringAscii("Test Campaign"),
          Cl.stringUtf8("Test Description"),
        ],
        deployer
      );
    });

    it("should return campaign details", () => {
      const campaign = simnet.callReadOnlyFn(
        "clarity-fund-contract",
        "get-campaign",
        [Cl.uint(1)],
        deployer
      );

      expect(campaign.result).toBeSome(
        expect.objectContaining({
          creator: Cl.principal(deployer),
          goal: Cl.uint(2000000),
          "total-pledged": Cl.uint(0),
          claimed: Cl.bool(false),
        })
      );
    });

    it("should return pledge details", () => {
      // Make a pledge
      simnet.callPublicFn(
        "clarity-fund-contract",
        "pledge",
        [Cl.uint(1), Cl.uint(300000)],
        user1
      );

      const pledge = simnet.callReadOnlyFn(
        "clarity-fund-contract",
        "get-pledge",
        [Cl.principal(user1), Cl.uint(1)],
        deployer
      );

      expect(pledge.result).toBeSome(
        Cl.tuple({
          amount: Cl.uint(300000),
          refunded: Cl.bool(false),
        })
      );
    });

    it("should identify successful campaigns", () => {
      // Meet the goal
      simnet.callPublicFn(
        "clarity-fund-contract",
        "pledge",
        [Cl.uint(1), Cl.uint(2000000)],
        user1
      );

      // Fast forward past deadline
      simnet.mineEmptyBlocks(15);

      const isSuccessful = simnet.callReadOnlyFn(
        "clarity-fund-contract",
        "is-campaign-successful",
        [Cl.uint(1)],
        deployer
      );

      expect(isSuccessful.result).toBeSome(Cl.bool(true));
    });

    it("should identify failed campaigns", () => {
      // Don't meet the goal
      simnet.callPublicFn(
        "clarity-fund-contract",
        "pledge",
        [Cl.uint(1), Cl.uint(500000)],
        user1
      );

      // Fast forward past deadline
      simnet.mineEmptyBlocks(15);

      const isFailed = simnet.callReadOnlyFn(
        "clarity-fund-contract",
        "is-campaign-failed",
        [Cl.uint(1)],
        deployer
      );

      expect(isFailed.result).toBeSome(Cl.bool(true));
    });

    it("should return none for non-existent campaigns", () => {
      const campaign = simnet.callReadOnlyFn(
        "clarity-fund-contract",
        "get-campaign",
        [Cl.uint(999)],
        deployer
      );

      expect(campaign.result).toBeNone();
    });
  });

  describe("End-to-End Scenarios", () => {
    it("should handle successful crowdfunding campaign", () => {
      // 1. Create campaign
      const createResult = simnet.callPublicFn(
        "clarity-fund-contract",
        "create-campaign",
        [
          Cl.uint(1500000), // 1.5 STX goal
          Cl.uint(20),
          Cl.stringAscii("Successful Campaign"),
          Cl.stringUtf8("This campaign will succeed"),
        ],
        deployer
      );

      expect(createResult.result).toBeOk(Cl.uint(1));

      // 2. Multiple backers pledge
      simnet.callPublicFn(
        "clarity-fund-contract",
        "pledge",
        [Cl.uint(1), Cl.uint(500000)],
        user1
      );

      simnet.callPublicFn(
        "clarity-fund-contract",
        "pledge",
        [Cl.uint(1), Cl.uint(600000)],
        user2
      );

      simnet.callPublicFn(
        "clarity-fund-contract",
        "pledge",
        [Cl.uint(1), Cl.uint(400000)],
        user3
      );

      // 3. Verify total pledged
      const campaign = simnet.callReadOnlyFn(
        "clarity-fund-contract",
        "get-campaign",
        [Cl.uint(1)],
        deployer
      );

      expect(campaign.result).toBeSome(
        expect.objectContaining({
          "total-pledged": Cl.uint(1500000), // Goal met exactly
        })
      );

      // 4. Fast forward past deadline
      simnet.mineEmptyBlocks(25);

      // 5. Creator claims funds
      const claimResult = simnet.callPublicFn(
        "clarity-fund-contract",
        "claim-funds",
        [Cl.uint(1)],
        deployer
      );

      expect(claimResult.result).toBeOk(Cl.uint(1500000));
    });

    it("should handle failed crowdfunding campaign with refunds", () => {
      // 1. Create campaign
      simnet.callPublicFn(
        "clarity-fund-contract",
        "create-campaign",
        [
          Cl.uint(2000000), // 2 STX goal
          Cl.uint(15),
          Cl.stringAscii("Failed Campaign"),
          Cl.stringUtf8("This campaign will fail"),
        ],
        deployer
      );

      // 2. Backers pledge (but don't meet goal)
      simnet.callPublicFn(
        "clarity-fund-contract",
        "pledge",
        [Cl.uint(1), Cl.uint(300000)],
        user1
      );

      simnet.callPublicFn(
        "clarity-fund-contract",
        "pledge",
        [Cl.uint(1), Cl.uint(400000)],
        user2
      );

      // 3. Fast forward past deadline
      simnet.mineEmptyBlocks(20);

      // 4. Backers claim refunds
      const refund1 = simnet.callPublicFn(
        "clarity-fund-contract",
        "claim-refund",
        [Cl.uint(1)],
        user1
      );

      const refund2 = simnet.callPublicFn(
        "clarity-fund-contract",
        "claim-refund",
        [Cl.uint(1)],
        user2
      );

      expect(refund1.result).toBeOk(Cl.uint(300000));
      expect(refund2.result).toBeOk(Cl.uint(400000));

      // 5. Verify campaign marked as failed
      const isFailed = simnet.callReadOnlyFn(
        "clarity-fund-contract",
        "is-campaign-failed",
        [Cl.uint(1)],
        deployer
      );

      expect(isFailed.result).toBeSome(Cl.bool(true));
    });
  });
});
