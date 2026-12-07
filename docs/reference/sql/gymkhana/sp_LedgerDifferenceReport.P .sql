
CREATE PROCEDURE [dbo].[sp_LedgerDifferenceReport]
    @BillingMonth       INT,
    @BillingYear        INT,
    @BillingCutoffDate  DATE = NULL,
    @PaymentCutoffDate  DATE = NULL,
    @MemberId           VARCHAR(50) = NULL,
    @OnlyDifferences    BIT = 1
AS
BEGIN
    SET NOCOUNT ON;

    -- Default cutoffs if not provided:
    -- Billing cutoff defaults to the last day of the target billing month/year.
    IF @BillingCutoffDate IS NULL
    BEGIN
        SET @BillingCutoffDate = EOMONTH(DATEFROMPARTS(@BillingYear, @BillingMonth, 1));
    END

    -- Payment cutoff defaults to the billing cutoff date.
    IF @PaymentCutoffDate IS NULL
    BEGIN
        SET @PaymentCutoffDate = @BillingCutoffDate;
    END

    -- ========= STEP 1: Aggregate Dr/Cr per Member using specified 6-branch ledger conditions =========
    ;WITH LedgerCTE AS
    (
        -- 1. All Invoice Details
    
        -- 2. Billing details facilityId '02001'
        SELECT 
            bm.memberid AS MemberId, 
            CAST(bd.amount AS INT) AS Dr, 
            CAST(0 AS INT) AS Cr
        FROM dbo.tblBillingDetails bd
        INNER JOIN dbo.tblBillingMains bm ON bd.billingId = bm.id
        INNER JOIN dbo.tblFacilitySegmentMasters fsm ON bd.facilityId = fsm.FacilityCode
        WHERE 
          bm.billingDate <= @BillingCutoffDate
		  union all
        -- 6. System Payments up to Payment Cutoff Date
        SELECT 
            p.memberid AS MemberId, 
            CAST(0 AS INT) AS Dr, 
            CAST(p.payment_amount AS INT) AS Cr
        FROM dbo.payments p
        WHERE p.payment_date <= @PaymentCutoffDate
    ),
    LedgerSummary AS
    (
        SELECT 
            MemberId,
            SUM(Dr) AS TotalDr,
            SUM(Cr) AS TotalCr,
            SUM(Dr) - SUM(Cr) AS LedgerBalance
        FROM LedgerCTE
        WHERE MemberId IS NOT NULL AND LTRIM(RTRIM(MemberId)) <> ''
        GROUP BY MemberId
    )

    -- ========= STEP 2: Compare target month billing against aggregated Ledger balance =========
    SELECT 
        bm.id                                                     AS BillId,
        ls.MemberId,
        m.FullName                                                AS MemberName,
        ls.TotalDr                                                AS LedgerDr,
        ls.TotalCr                                                AS LedgerCr,
        ls.LedgerBalance                                          AS LedgerBalance,
        ISNULL(bm.totalBill, 0)                                   AS TotalBill,
        ISNULL(bm.payment, 0)                                     AS Payment,
        (ISNULL(bm.totalBill, 0) - ISNULL(bm.payment, 0))         AS BillBalance,
        (ls.LedgerBalance - (ISNULL(bm.totalBill, 0) - ISNULL(bm.payment, 0))) AS Difference
    FROM LedgerSummary ls
    INNER JOIN dbo.tblBillingMains bm 
        ON LTRIM(RTRIM(ls.MemberId)) = LTRIM(RTRIM(bm.memberId))
    LEFT JOIN dbo.tblMembers m 
        ON LTRIM(RTRIM(ls.MemberId)) = LTRIM(RTRIM(m.MemberId))
    WHERE bm.billingMonth = @BillingMonth
      AND bm.billingYear = @BillingYear
      AND bm.isbill = 1
      AND (@MemberId IS NULL OR LTRIM(RTRIM(bm.memberId)) = LTRIM(RTRIM(@MemberId)))
      AND (
            @OnlyDifferences = 0 
            OR (ls.LedgerBalance - (ISNULL(bm.totalBill, 0) - ISNULL(bm.payment, 0))) <> 0
          )
    ORDER BY ls.MemberId;
END
