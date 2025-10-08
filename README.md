# ClarityFund - Decentralized Crowdfunding Platform

[![Clarity](https://img.shields.io/badge/Clarity-Smart%20Contract-5546FF)](https://clarity-lang.org/)
[![Stacks](https://img.shields.io/badge/Built%20on-Stacks-5546FF)](https://www.stacks.co/)

A fully decentralized, transparent, and censorship-resistant crowdfunding platform built on Stacks blockchain using Clarity smart contracts.

## 🌟 Project Vision

ClarityFund empowers creators to raise funds for their projects without relying on traditional intermediaries, while providing backers with complete transparency and the security of a smart contract-based escrow system.

The platform uses a Clarity smart contract that acts as a **trustless third party**, holding all pledged funds securely until a campaign's funding goal is met. This eliminates platform risk and puts control back in the hands of users.

## ✨ Features (Level 2: Wayfinder Grant)

### Core Crowdfunding Engine

- ✅ **Campaign Creation**: Creators can launch campaigns with a funding goal, duration, title, and description
- ✅ **Trustless Pledging**: Backers pledge STX tokens held securely in the smart contract (not by the creator)
- ✅ **Transparent Progress Tracking**: Real-time, on-chain data about amount raised and time remaining
- ✅ **Automated Fund Lifecycle**:
  - **Successful Payout**: Creators withdraw funds when goal is met before deadline
  - **Failed Refund**: Backers reclaim pledges if goal is not met by deadline

## 🏗️ Architecture

### Smart Contract: `clarity-fund-contract.clar`

The contract implements a secure escrow system with the following components:

#### Data Structures

**Campaigns Map**

```clarity
{
  creator: principal,         // Campaign creator's address
  goal: uint,                 // Funding goal in microSTX
  deadline: uint,             // Campaign end block height
  total-pledged: uint,        // Current amount pledged
  claimed: bool,              // Whether funds have been claimed
  title: string-ascii,        // Campaign title
  description: string-utf8    // Campaign description
}
```

**Pledges Map**

```clarity
{
  backer: principal,          // Backer's address
  campaign-id: uint,          // Campaign identifier
  amount: uint,               // Pledged amount
  refunded: bool              // Whether pledge has been refunded
}
```

#### State Transitions

```
┌─────────┐
│ CREATED │
└────┬────┘
     │
     ▼
┌─────────────┐
│   ACTIVE    │ ◄── Accepting pledges (before deadline)
└──────┬──────┘
       │
       ├─────────────┐
       │             │
       ▼             ▼
┌──────────────┐  ┌──────────────┐
│  SUCCESSFUL  │  │    FAILED    │
│ Goal Met ✓   │  │ Goal Not Met │
└──────────────┘  └──────────────┘
       │             │
       ▼             ▼
  Creator         Backers
  Claims Funds    Claim Refunds
```

### Core Functions

#### Public Functions

1. **`create-campaign`**

   - Creates a new crowdfunding campaign
   - Parameters: goal, duration, title, description
   - Returns: campaign-id

2. **`pledge`**

   - Pledge STX to a campaign
   - Parameters: campaign-id, amount
   - Transfers STX to contract escrow
   - Can be called multiple times by same backer

3. **`claim-funds`**

   - Creator withdraws funds from successful campaign
   - Only callable after deadline if goal was met
   - Prevents double-claiming

4. **`claim-refund`**
   - Backer reclaims pledge from failed campaign
   - Only callable after deadline if goal was not met
   - Prevents double-refunding

#### Read-Only Functions

- `get-campaign`: Retrieve campaign details
- `get-pledge`: Get backer's pledge information
- `get-campaign-count`: Total number of campaigns
- `is-campaign-successful`: Check if campaign succeeded
- `is-campaign-failed`: Check if campaign failed

## 🔒 Security Features

- **Trustless Escrow**: All funds held by smart contract, not by any party
- **Time-locked**: Funds only released after deadline passes
- **Condition-based**: Payouts only when goal is met; refunds only when not met
- **Double-spend Protection**: Prevents claiming funds or refunds twice
- **Permission Checks**: Only creator can claim funds; only backers can claim refunds
- **No Admin Privileges**: Contract deployer has no special access to funds

## 🚀 Getting Started

### Prerequisites

- [Clarinet](https://github.com/hirosystems/clarinet) installed
- Node.js and npm for running tests

### Installation

```bash
# Clone the repository
git clone <repository-url>
cd wayfinder2

# Install dependencies
npm install
```

### Run Contract Checks

```bash
# Verify contract syntax and analysis
clarinet check
```

### Run Tests

```bash
# Run comprehensive test suite
npm test

# Run with coverage report
npm run test:report
```

## 📝 Usage Examples

### Creating a Campaign

```clarity
(contract-call? .clarity-fund-contract create-campaign
  u1000000          ;; Goal: 1 STX (in microSTX)
  u100              ;; Duration: 100 blocks
  "My Project"      ;; Title
  "Description"     ;; Description
)
;; Returns: (ok u1) - Campaign ID
```

### Pledging to a Campaign

```clarity
(contract-call? .clarity-fund-contract pledge
  u1                ;; Campaign ID
  u500000           ;; Pledge: 0.5 STX
)
;; Returns: (ok true)
```

### Claiming Funds (Creator)

```clarity
;; After deadline passes and goal is met
(contract-call? .clarity-fund-contract claim-funds u1)
;; Returns: (ok total-amount)
```

### Claiming Refund (Backer)

```clarity
;; After deadline passes and goal is not met
(contract-call? .clarity-fund-contract claim-refund u1)
;; Returns: (ok pledge-amount)
```

## 🧪 Test Coverage

The test suite covers:

- ✅ Campaign creation with validation
- ✅ Multiple campaigns and ID incrementing
- ✅ Pledging mechanics and accumulation
- ✅ Multiple backers support
- ✅ Successful fund claiming by creators
- ✅ Failed campaign refunds for backers
- ✅ Edge cases (zero amounts, non-existent campaigns, expired deadlines)
- ✅ Double-claim prevention
- ✅ Unauthorized access prevention
- ✅ Read-only function accuracy

Current coverage: **>90%**

## 🛣️ Roadmap

### ✅ Level 2: Wayfinder Grant [$750] - COMPLETED

- Core smart contract implementation
- Comprehensive documentation
- Unit tests with high coverage
- Contract passes `clarinet check`

### 🔄 Level 3: Mountaineer Grant [$1K] - UPCOMING

- Frontend web application
- Wallet integration
- Campaign browsing and creation UI
- Testnet deployment

### 🔮 Level 4: Alpinist Grant [$2K] - PLANNED

- NFT reward system (SIP-009)
- Tiered backer badges
- Enhanced UI for rewards

### 🎯 Level 5: Stacks Sherpa [$3K] - PLANNED

- sBTC funding support
- User onboarding
- Security audit
- Mainnet deployment

## 📚 Documentation

- **Inline Code Documentation**: The contract contains extensive comments explaining all logic, state transitions, and security assumptions
- **API Reference**: See contract read-only functions for querying campaign state
- **Test Suite**: Review `tests/clarity-fund-contract.test.ts` for usage examples

## 🤝 Contributing

This project is part of the LearnWeb3 Wayfinder Grant program. Contributions are welcome!

## 📄 License

MIT License

## 🔗 Links

- [Stacks Documentation](https://docs.stacks.co/)
- [Clarity Language](https://clarity-lang.org/)
- [Clarinet](https://github.com/hirosystems/clarinet)
- [LearnWeb3](https://learnweb3.io/)

---

**Built with ❤️ for the Stacks ecosystem**
