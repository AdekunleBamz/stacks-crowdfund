;; ====================================================================================================
;; ClarityFund - Decentralized Crowdfunding Platform
;; ====================================================================================================
;;
;; This smart contract implements a trustless escrow system for crowdfunding campaigns.
;; It eliminates the need for intermediaries by using blockchain-based smart contracts to hold
;; and manage pledged funds.
;;
;; STATE TRANSITIONS:
;; 1. ACTIVE: Campaign is accepting pledges (before deadline)
;; 2. SUCCESSFUL: Goal met before deadline -> Creator can claim funds
;; 3. FAILED: Deadline passed without meeting goal -> Backers can reclaim pledges
;;
;; SECURITY ASSUMPTIONS:
;; - The contract holds all pledged funds in escrow
;; - Funds are only released when specific conditions are met (goal + deadline)
;; - No single party (including contract deployer) can access funds without meeting conditions
;; - All state transitions are transparent and verifiable on-chain
;; ====================================================================================================

;; ====================================================================================================
;; CONSTANTS
;; ====================================================================================================

;; Error codes
(define-constant ERR_UNAUTHORIZED (err u100))
(define-constant ERR_CAMPAIGN_NOT_FOUND (err u101))
(define-constant ERR_CAMPAIGN_ENDED (err u102))
(define-constant ERR_CAMPAIGN_ACTIVE (err u103))
(define-constant ERR_GOAL_NOT_MET (err u104))
(define-constant ERR_GOAL_ALREADY_MET (err u105))
(define-constant ERR_INVALID_AMOUNT (err u106))
(define-constant ERR_NO_PLEDGE_FOUND (err u107))
(define-constant ERR_INVALID_GOAL (err u108))
(define-constant ERR_INVALID_DEADLINE (err u109))

;; Contract owner for administrative functions
(define-constant CONTRACT_OWNER tx-sender)

;; ====================================================================================================
;; DATA MAPS & VARIABLES
;; ====================================================================================================

;; Campaign counter to generate unique IDs
(define-data-var campaign-counter uint u0)

;; campaigns: Stores all campaign details
;; Key: campaign-id (uint)
;; Value: tuple containing campaign metadata and state
(define-map campaigns
  uint
  {
    creator: principal,           ;; Address of campaign creator
    goal: uint,                   ;; Funding goal in microSTX
    deadline: uint,               ;; Campaign end block height
    total-pledged: uint,          ;; Current total pledged amount
    claimed: bool,                ;; Whether funds have been claimed by creator
    title: (string-ascii 100),   ;; Campaign title
    description: (string-utf8 500) ;; Campaign description
  }
)

;; pledges: Tracks individual backer pledges per campaign
;; Key: tuple of (backer principal, campaign-id)
;; Value: tuple containing pledge amount and whether it's been refunded
(define-map pledges
  { backer: principal, campaign-id: uint }
  { amount: uint, refunded: bool }
)

;; ====================================================================================================
;; PRIVATE FUNCTIONS
;; ====================================================================================================

;; Check if a campaign has reached its deadline
;; @param deadline: The block height when the campaign ends
;; @returns: true if current block height >= deadline
(define-private (is-campaign-ended (deadline uint))
  (>= stacks-block-height deadline)
)

;; Check if a campaign has met its funding goal
;; @param campaign-id: The unique identifier of the campaign
;; @returns: true if total-pledged >= goal
(define-private (is-goal-met (campaign-id uint))
  (match (map-get? campaigns campaign-id)
    campaign (>= (get total-pledged campaign) (get goal campaign))
    false
  )
)

;; ====================================================================================================
;; PUBLIC FUNCTIONS - Campaign Management
;; ====================================================================================================

;; Create a new crowdfunding campaign
;; @param goal: Funding goal in microSTX (must be > 0)
;; @param duration: Number of blocks until deadline (must be > 0)
;; @param title: Campaign title (max 100 ASCII characters)
;; @param description: Campaign description (max 500 UTF-8 characters)
;; @returns: (ok campaign-id) on success, error code on failure
(define-public (create-campaign 
  (goal uint) 
  (duration uint)
  (title (string-ascii 100))
  (description (string-utf8 500))
)
  (let
    (
      (campaign-id (+ (var-get campaign-counter) u1))
      (deadline (+ stacks-block-height duration))
    )
    ;; Validate goal is positive
    (asserts! (> goal u0) ERR_INVALID_GOAL)
    ;; Validate duration is positive
    (asserts! (> duration u0) ERR_INVALID_DEADLINE)
    
    ;; Store campaign details
    (map-set campaigns campaign-id
      {
        creator: tx-sender,
        goal: goal,
        deadline: deadline,
        total-pledged: u0,
        claimed: false,
        title: title,
        description: description
      }
    )
    
    ;; Increment counter for next campaign
    (var-set campaign-counter campaign-id)
    


    
    ;; Return campaign ID
    (ok campaign-id)
  )
)

;; ====================================================================================================
;; PUBLIC FUNCTIONS - Pledging
;; ====================================================================================================

;; Pledge funds to a campaign
;; @param campaign-id: The unique identifier of the campaign to back
;; @param amount: Amount to pledge in microSTX (must be > 0)
;; @returns: (ok true) on success, error code on failure
(define-public (pledge (campaign-id uint) (amount uint))
  (let
    (
      (campaign (unwrap! (map-get? campaigns campaign-id) ERR_CAMPAIGN_NOT_FOUND))
      (existing-pledge (default-to { amount: u0, refunded: false } 
                                   (map-get? pledges { backer: tx-sender, campaign-id: campaign-id })))
      (new-pledge-amount (+ (get amount existing-pledge) amount))
    )
    ;; Validate campaign hasn't ended
    (asserts! (not (is-campaign-ended (get deadline campaign))) ERR_CAMPAIGN_ENDED)
    ;; Validate pledge amount is positive
    (asserts! (> amount u0) ERR_INVALID_AMOUNT)
    
    ;; Transfer STX from backer to contract (escrow)
    (try! (stx-transfer? amount tx-sender (as-contract tx-sender)))
    
    ;; Update pledge record
    (map-set pledges 
      { backer: tx-sender, campaign-id: campaign-id }
      { amount: new-pledge-amount, refunded: false }
    )
    
    ;; Update campaign total
    (map-set campaigns campaign-id
      (merge campaign { total-pledged: (+ (get total-pledged campaign) amount) })
    )
    
    ;; Emit event
    (print { event: "pledge_made", campaign-id: campaign-id, backer: tx-sender, amount: amount, total-pledged: (+ (get total-pledged campaign) amount) })

    ;; Emit event

    
    (ok true)
  )
)

;; ====================================================================================================
;; PUBLIC FUNCTIONS - Fund Distribution
;; ====================================================================================================

;; Claim funds by campaign creator (only if goal met before deadline)
;; @param campaign-id: The unique identifier of the campaign
;; @returns: (ok total-amount) on success, error code on failure
(define-public (claim-funds (campaign-id uint))
  (let
    (
      (campaign (unwrap! (map-get? campaigns campaign-id) ERR_CAMPAIGN_NOT_FOUND))
      (total-amount (get total-pledged campaign))
    )
    ;; Only creator can claim
    (asserts! (is-eq tx-sender (get creator campaign)) ERR_UNAUTHORIZED)
    ;; Campaign must have ended
    (asserts! (is-campaign-ended (get deadline campaign)) ERR_CAMPAIGN_ACTIVE)
    ;; Goal must be met
    (asserts! (is-goal-met campaign-id) ERR_GOAL_NOT_MET)
    ;; Funds must not have been claimed already
    (asserts! (not (get claimed campaign)) ERR_GOAL_ALREADY_MET)
    
    ;; Transfer funds from contract to creator
    (try! (as-contract (stx-transfer? total-amount tx-sender (get creator campaign))))
    
    ;; Mark as claimed
    (map-set campaigns campaign-id
      (merge campaign { claimed: true })
    )
    
    ;; Emit event
    (print { event: "funds_claimed", campaign-id: campaign-id, creator: tx-sender, amount: total-amount })
    
    ;; Emit event

    
    (ok total-amount)
  )
)

;; Claim refund by backer (only if goal not met after deadline)
;; @param campaign-id: The unique identifier of the campaign
;; @returns: (ok refund-amount) on success, error code on failure
(define-public (claim-refund (campaign-id uint))
  (let
    (
      (campaign (unwrap! (map-get? campaigns campaign-id) ERR_CAMPAIGN_NOT_FOUND))
      (backer-pledge (unwrap! (map-get? pledges { backer: tx-sender, campaign-id: campaign-id }) 
                      ERR_NO_PLEDGE_FOUND))
      (refund-amount (get amount backer-pledge))
      (backer tx-sender)
    )
    ;; Campaign must have ended
    (asserts! (is-campaign-ended (get deadline campaign)) ERR_CAMPAIGN_ACTIVE)
    ;; Goal must NOT be met
    (asserts! (not (is-goal-met campaign-id)) ERR_GOAL_ALREADY_MET)
    ;; Must not have been refunded already
    (asserts! (not (get refunded backer-pledge)) ERR_GOAL_ALREADY_MET)
    
    ;; Transfer refund from contract to backer
    (try! (as-contract (stx-transfer? refund-amount tx-sender backer)))
    
    ;; Mark as refunded
    (map-set pledges 
      { backer: backer, campaign-id: campaign-id }
      (merge backer-pledge { refunded: true })
    )
    
    ;; Emit event
    (print { event: "refund_claimed", campaign-id: campaign-id, backer: backer, amount: refund-amount })

    ;; Emit event

    
    (ok refund-amount)
  )
)

;; ====================================================================================================
;; READ-ONLY FUNCTIONS
;; ====================================================================================================

;; Get campaign details
;; @param campaign-id: The unique identifier of the campaign
;; @returns: (some campaign-data) or none if not found
(define-read-only (get-campaign (campaign-id uint))
  (map-get? campaigns campaign-id)
)

;; Get pledge details for a specific backer and campaign
;; @param backer: The principal address of the backer
;; @param campaign-id: The unique identifier of the campaign
;; @returns: (some pledge-data) or none if not found
(define-read-only (get-pledge (backer principal) (campaign-id uint))
  (map-get? pledges { backer: backer, campaign-id: campaign-id })
)

;; Get current campaign counter (total campaigns created)
;; @returns: The current campaign counter value
(define-read-only (get-campaign-count)
  (var-get campaign-counter)
)

;; Check if campaign is successful (goal met before deadline)
;; @param campaign-id: The unique identifier of the campaign
;; @returns: (some true/false) or none if campaign not found
(define-read-only (is-campaign-successful (campaign-id uint))
  (match (map-get? campaigns campaign-id)
    campaign (some (and 
                    (is-campaign-ended (get deadline campaign))
                    (is-goal-met campaign-id)))
    none
  )
)

;; Check if campaign has failed (deadline passed without meeting goal)
;; @param campaign-id: The unique identifier of the campaign
;; @returns: (some true/false) or none if campaign not found
(define-read-only (is-campaign-failed (campaign-id uint))
  (match (map-get? campaigns campaign-id)
    campaign (some (and 
                    (is-campaign-ended (get deadline campaign))
                    (not (is-goal-met campaign-id))))
    none
  )
)
