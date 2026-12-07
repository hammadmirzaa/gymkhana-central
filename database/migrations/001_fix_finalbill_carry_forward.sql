-- 001_fix_finalbill_carry_forward.sql
-- Fixes the November "Opening Balance = 0" problem for members whose previous-month bill
-- was saved with isbill = 0 (e.g. new-member registration bills).
-- ADDITIVE / SAFE: only ALTERs 4 stored procedures. No table or data is touched.
-- The original definitions are saved automatically into dbo.schema_migration_backups
-- by the runner (see -- @backup lines), so this can be reverted with 001_revert.

-- @backup dbo.sp_FinalBill
GO
ALTER PROCEDURE [dbo].[sp_FinalBill]
    @BillingMonth   INT,
    @BillingYear    INT,
    @MemberType     VARCHAR(50)
AS
BEGIN
    SET NOCOUNT ON;

    ----------------------------------------------------------------------
    -- Date range for current billing month and previous month/year
    ----------------------------------------------------------------------
    DECLARE @FromDate DATE = DATEFROMPARTS(@BillingYear, @BillingMonth, 1);
    DECLARE @ToDate   DATE = EOMONTH(@FromDate);

    DECLARE @PrevMonth INT, @PrevYear INT;

    IF @BillingMonth = 1
    BEGIN
        SET @PrevMonth = 12;
        SET @PrevYear  = @BillingYear - 1;
    END
    ELSE
    BEGIN
        SET @PrevMonth = @BillingMonth - 1;
        SET @PrevYear  = @BillingYear;
    END

    ----------------------------------------------------------------------
    -- 1) Eligible Members
    -- Exclude members whose current month bill is already finalized
    ----------------------------------------------------------------------
    ;WITH EligibleMembers AS
    (
        SELECT
            m.MemberId,
            m.Title,
            m.FullName
        FROM dbo.tblMembers m
        WHERE m.MemberShipStatus IN (1, 5)
          AND m.StopBillGeneration = 0
          AND m.MemberType = @MemberType

          AND NOT EXISTS
          (
              SELECT 1
              FROM dbo.tblBillingMains b
              WHERE b.memberId = m.MemberId
                AND b.billingMonth = @BillingMonth
                AND b.billingYear = @BillingYear
                AND (
                  b.isbill = 1
                  OR ( b.isbill = 0
                       AND NOT EXISTS ( SELECT 1 FROM dbo.tblBillingMains fx
                                        WHERE fx.memberId = b.memberId
                                          AND fx.billingMonth = b.billingMonth
                                          AND fx.billingYear  = b.billingYear
                                          AND fx.isbill = 1 ) )
                )
          )
    ),

    ----------------------------------------------------------------------
    -- 2) Food Charges
    ----------------------------------------------------------------------
    FoodCharge AS
    (
        SELECT
            memberId,
            SUM(foodAmount) AS FoodAmount
        FROM dbo.tblFood
        WHERE foodMonth = @BillingMonth
          AND foodYear = @BillingYear
        GROUP BY memberId
    ),

    ----------------------------------------------------------------------
    -- 3) Previous Month Opening Balance
    ----------------------------------------------------------------------
    OpeningBalanceDetail AS
    (
        SELECT
            b.memberId,
            d.facilityId,
            f.FacilityName,
            SUM(d.opening_balance + d.amount - d.paid_amount) AS OpeningAmount,
            (b.totalBill - b.payment) AS OpeningBalanceMain
        FROM dbo.tblBillingMains b
        INNER JOIN dbo.tblBillingDetails d
            ON b.id = d.billingId
        LEFT JOIN dbo.tblFacilitySegmentMasters f
            ON f.FacilityCode = d.facilityId
        WHERE b.billingMonth = @PrevMonth
          AND b.billingYear = @PrevYear
          AND (
                  b.isbill = 1
                  OR ( b.isbill = 0
                       AND NOT EXISTS ( SELECT 1 FROM dbo.tblBillingMains fx
                                        WHERE fx.memberId = b.memberId
                                          AND fx.billingMonth = b.billingMonth
                                          AND fx.billingYear  = b.billingYear
                                          AND fx.isbill = 1 ) )
                )
        GROUP BY
            b.memberId,
            d.facilityId,
            f.FacilityName,
            b.totalBill,
            b.payment
    ),

    OpeningBalance AS
    (
        SELECT
            memberId,
            SUM(OpeningAmount) AS OpeningAmount,
            OpeningBalanceMain
        FROM OpeningBalanceDetail
        GROUP BY memberId, OpeningBalanceMain
    ),

    ----------------------------------------------------------------------
    -- 4a) Recurring Facility Charges
    ----------------------------------------------------------------------
    RecurringFacility AS
    (
        SELECT
            mf.MemberId,
            SUM(mf.CustomizeRate) AS RecurringAmount
        FROM dbo.tblMembersFacilities mf
        INNER JOIN dbo.tblFacilitySegmentMasters f
            ON f.FacilityCode = mf.FacilityCode
        GROUP BY mf.MemberId
    ),

    ----------------------------------------------------------------------
    -- 4a Detail) Available Facilities
    ----------------------------------------------------------------------
    RecurringFacilityDetail AS
    (
        SELECT
            mf.MemberId,
            f.FacilityName,
            mf.CustomizeRate
        FROM dbo.tblMembersFacilities mf
        INNER JOIN dbo.tblFacilitySegmentMasters f
            ON f.FacilityCode = mf.FacilityCode
    ),

    ----------------------------------------------------------------------
    -- 4b) Invoice Facility Charges
    ----------------------------------------------------------------------
    InvoiceFacility AS
    (
        SELECT
            im.MemberId,
            SUM(idt.Amount) AS InvoiceAmount
        FROM dbo.tblInvoiceMasters im
        INNER JOIN dbo.tblInvoiceDetails idt
            ON im.id = idt.InvoiceId
        INNER JOIN dbo.tblFacilitySegmentMasters f
            ON f.FacilityCode = idt.FacilityCode
        WHERE im.IsDelete = 0
          AND im.InvoiceDate >= @FromDate
          AND im.InvoiceDate < DATEADD(DAY, 1, @ToDate)
        GROUP BY im.MemberId
    ),

    ----------------------------------------------------------------------
    -- 4c) Credit Note Facility Charges
    ----------------------------------------------------------------------
    CreditFacility AS
    (
        SELECT
            cm.MemberId,
            SUM(cd.Amount) AS CreditAmount
        FROM dbo.tblCreditNoteMasters cm
        INNER JOIN dbo.tblCreditNoteDetails cd
            ON cm.id = cd.InvoiceId
        INNER JOIN dbo.tblFacilitySegmentMasters f
            ON f.FacilityCode = cd.FacilityCode
        WHERE cm.InvoiceDate >= @FromDate
          AND cm.InvoiceDate < DATEADD(DAY, 1, @ToDate)
        GROUP BY cm.MemberId
    ),

    ----------------------------------------------------------------------
    -- 4d) Attendance Based Facility Charges
    ----------------------------------------------------------------------
    AttendanceFacility AS
    (
        SELECT
            MemberId,
            SUM(FacilityRate) AS AttendanceAmount
        FROM
        (
            SELECT DISTINCT
                ma.MemberId,
                f.FacilityCode,
                f.FacilityRate
            FROM dbo.tblManualAttendance ma
            INNER JOIN dbo.tblFacilitySegmentMasters f
                ON f.FacilityCode = ma.FacilityCode
            WHERE ma.AttendanceDate >= @FromDate
              AND ma.AttendanceDate < DATEADD(DAY, 1, @ToDate)
        ) x
        GROUP BY MemberId
    )

    ----------------------------------------------------------------------
    -- 5) Final Bill Report
    ----------------------------------------------------------------------
    SELECT
        em.MemberId AS [Member ID],
        em.FullName AS [Member Name],

        ISNULL(fc.FoodAmount, 0) AS [Food],

        STUFF
        (
            (
                SELECT
                    CHAR(13) + CHAR(10)
                    + ISNULL(obd.FacilityName, obd.facilityId) + '='
                    + CAST(obd.OpeningAmount AS VARCHAR(20))
                FROM OpeningBalanceDetail obd
                WHERE obd.memberId = em.MemberId
                ORDER BY obd.facilityId
                FOR XML PATH(''), TYPE
            ).value('.', 'NVARCHAR(MAX)'),
            1, 2, ''
        ) AS [Opeining Balance],

        CAST(NULL AS VARCHAR(50)) AS [Payment],

        STUFF
        (
            (
                SELECT
                    CHAR(13) + CHAR(10)
                    + rfd.FacilityName + '='
                    + CAST(rfd.CustomizeRate AS VARCHAR(20))
                FROM RecurringFacilityDetail rfd
                WHERE rfd.MemberId = em.MemberId
                ORDER BY rfd.FacilityName
                FOR XML PATH(''), TYPE
            ).value('.', 'NVARCHAR(MAX)'),
            1, 2, ''
        ) AS [Available Facilities],

        'total opening amount='
        + CAST(ISNULL(ob.OpeningBalanceMain, 0) AS VARCHAR(20))
        + CHAR(13) + CHAR(10)
        + 'total bill='
        + CAST
        (
            (
                ISNULL(rf.RecurringAmount, 0)
                + ISNULL(inv.InvoiceAmount, 0)
                + ISNULL(att.AttendanceAmount, 0)
                - ISNULL(cr.CreditAmount, 0)
            ) AS VARCHAR(20)
        )
        + CHAR(13) + CHAR(10)
        + 'total payed=0'
        + CHAR(13) + CHAR(10)
        + 'total Food='
        + CAST(ISNULL(fc.FoodAmount, 0) AS VARCHAR(20))
        + CHAR(13) + CHAR(10)
        + 'Grand total='
        + REPLACE
        (
            CONVERT
            (
                VARCHAR(20),
                CAST
                (
                    (
                        ISNULL(ob.OpeningBalanceMain, 0)
                        + ISNULL(rf.RecurringAmount, 0)
                        + ISNULL(inv.InvoiceAmount, 0)
                        + ISNULL(att.AttendanceAmount, 0)
                        - ISNULL(cr.CreditAmount, 0)
                        + ISNULL(fc.FoodAmount, 0)
                    ) AS MONEY
                ),
                1
            ),
            '.00',
            ''
        ) AS [Total Amount],

        (
            ISNULL(ob.OpeningBalanceMain, 0)
            + ISNULL(rf.RecurringAmount, 0)
            + ISNULL(inv.InvoiceAmount, 0)
            + ISNULL(att.AttendanceAmount, 0)
            - ISNULL(cr.CreditAmount, 0)
            + ISNULL(fc.FoodAmount, 0)
        ) AS GrandTotalNumeric

    FROM EligibleMembers em

    LEFT JOIN FoodCharge fc
        ON fc.memberId = em.MemberId

    LEFT JOIN OpeningBalance ob
        ON ob.memberId = em.MemberId

    LEFT JOIN RecurringFacility rf
        ON rf.MemberId = em.MemberId

    LEFT JOIN InvoiceFacility inv
        ON inv.MemberId = em.MemberId

    LEFT JOIN CreditFacility cr
        ON cr.MemberId = em.MemberId

    LEFT JOIN AttendanceFacility att
        ON att.MemberId = em.MemberId

    ORDER BY em.MemberId;

END
GO

-- @backup dbo.sp_FinalBill_SingleMember
GO
ALTER PROCEDURE dbo.sp_FinalBill_SingleMember
    @MemberId       VARCHAR(50),
    @BillingMonth   INT,
    @BillingYear    INT
AS
BEGIN
    SET NOCOUNT ON;

    ----------------------------------------------------------------------
    -- Date range for "this" billing month, and previous month/year
    ----------------------------------------------------------------------
    DECLARE @FromDate DATE = DATEFROMPARTS(@BillingYear, @BillingMonth, 1);
    DECLARE @ToDate   DATE = EOMONTH(@FromDate);

    DECLARE @PrevMonth INT, @PrevYear INT;
    IF @BillingMonth = 1
    BEGIN
        SET @PrevMonth = 12;
        SET @PrevYear  = @BillingYear - 1;
    END
    ELSE
    BEGIN
        SET @PrevMonth = @BillingMonth - 1;
        SET @PrevYear  = @BillingYear;
    END

    ----------------------------------------------------------------------
    -- 1) Eligible single member (Allows preview even if already billed)
    ----------------------------------------------------------------------
    ;WITH EligibleMembers AS (
        SELECT m.MemberId, m.Title, m.FullName
        FROM dbo.tblMembers m
        WHERE m.MemberId = @MemberId
          AND (m.MemberShipStatus = 1 OR m.MemberShipStatus = 5)
          AND m.StopBillGeneration = 0
    ),

    ----------------------------------------------------------------------
    -- 2) Food charge for the month
    ----------------------------------------------------------------------
    FoodCharge AS (
        SELECT memberId, SUM(foodAmount) AS FoodAmount
        FROM dbo.tblFood
        WHERE memberId  = @MemberId
          AND foodMonth = @BillingMonth
          AND foodYear  = @BillingYear
        GROUP BY memberId
    ),

    ----------------------------------------------------------------------
    -- 3) Opening balance from previous month (Only finalized bills: isbill = 1)
    ----------------------------------------------------------------------
    OpeningBalanceDetail AS (
        SELECT b.memberId, d.facilityId,
               f.FacilityName,
               SUM(d.opening_balance + d.amount - d.paid_amount) AS OpeningAmount,
               (b.totalBill - b.payment) AS OpeningBalanceMain
        FROM dbo.tblBillingMains b
        INNER JOIN dbo.tblBillingDetails d ON b.id = d.billingId
        LEFT JOIN dbo.tblFacilitySegmentMasters f ON f.FacilityCode = d.facilityId
        WHERE b.memberId     = @MemberId
          AND b.billingMonth = @PrevMonth
          AND b.billingYear  = @PrevYear
          AND (
                  b.isbill = 1
                  OR ( b.isbill = 0
                       AND NOT EXISTS ( SELECT 1 FROM dbo.tblBillingMains fx
                                        WHERE fx.memberId = b.memberId
                                          AND fx.billingMonth = b.billingMonth
                                          AND fx.billingYear  = b.billingYear
                                          AND fx.isbill = 1 ) )
                )
        GROUP BY b.memberId, d.facilityId, f.FacilityName, b.totalBill, b.payment
    ),
    OpeningBalance AS (
        SELECT
            memberId,
            SUM(OpeningAmount) AS OpeningAmount,
            OpeningBalanceMain
        FROM OpeningBalanceDetail
        GROUP BY memberId, OpeningBalanceMain
    ),

    ----------------------------------------------------------------------
    -- 4a) Recurring facility charges
    ----------------------------------------------------------------------
    RecurringFacility AS (
        SELECT mf.MemberId,
               SUM(mf.CustomizeRate) AS RecurringAmount
        FROM dbo.tblMembersFacilities mf
        INNER JOIN dbo.tblFacilitySegmentMasters f
                ON f.FacilityCode = mf.FacilityCode
        WHERE mf.MemberId = @MemberId
        GROUP BY mf.MemberId
    ),

    ----------------------------------------------------------------------
    -- 4a-detail) Non-aggregated recurring facility rows
    ----------------------------------------------------------------------
    RecurringFacilityDetail AS (
        SELECT mf.MemberId,
               f.FacilityName,
               mf.CustomizeRate
        FROM dbo.tblMembersFacilities mf
        INNER JOIN dbo.tblFacilitySegmentMasters f
                ON f.FacilityCode = mf.FacilityCode
        WHERE mf.MemberId = @MemberId
    ),

    ----------------------------------------------------------------------
    -- 4b) Invoice facility charges
    ----------------------------------------------------------------------
    InvoiceFacility AS (
        SELECT im.MemberId,
               SUM(idt.Amount) AS InvoiceAmount
        FROM dbo.tblInvoiceMasters im
        INNER JOIN dbo.tblInvoiceDetails idt ON im.id = idt.InvoiceId
        INNER JOIN dbo.tblFacilitySegmentMasters f
                ON f.FacilityCode = idt.FacilityCode
        WHERE im.MemberId = @MemberId
          AND im.IsDelete = 0
          AND im.InvoiceDate BETWEEN @FromDate AND @ToDate
        GROUP BY im.MemberId
    ),

    ----------------------------------------------------------------------
    -- 4c) Credit note facility charges
    ----------------------------------------------------------------------
    CreditFacility AS (
        SELECT cm.MemberId,
               SUM(cd.Amount) AS CreditAmount
        FROM dbo.tblCreditNoteMasters cm
        INNER JOIN dbo.tblCreditNoteDetails cd ON cm.id = cd.InvoiceId
        INNER JOIN dbo.tblFacilitySegmentMasters f
                ON f.FacilityCode = cd.FacilityCode
        WHERE cm.MemberId = @MemberId
          AND cm.InvoiceDate BETWEEN @FromDate AND @ToDate
        GROUP BY cm.MemberId
    ),

    ----------------------------------------------------------------------
    -- 4d) Attendance-based facility charges
    ----------------------------------------------------------------------
    AttendanceFacility AS (
        SELECT MemberId, SUM(FacilityRate) AS AttendanceAmount
        FROM (
            SELECT DISTINCT ma.MemberId, f.FacilityCode, f.FacilityRate
            FROM dbo.tblManualAttendance ma
            INNER JOIN dbo.tblFacilitySegmentMasters f
                    ON f.FacilityCode = ma.FacilityCode
            WHERE ma.MemberId = @MemberId
              AND ma.AttendanceDate BETWEEN @FromDate AND @ToDate
        ) x
        GROUP BY MemberId
    )

    ----------------------------------------------------------------------
    -- Final SELECT
    ----------------------------------------------------------------------
    SELECT
        em.MemberId                                            AS [Member ID],
        em.FullName                                            AS [Member Name],

        ISNULL(fc.FoodAmount, 0)                               AS [Food],

        STUFF((
            SELECT CHAR(13) + CHAR(10)
                   + ISNULL(obd.FacilityName, obd.facilityId) + '='
                   + CAST(obd.OpeningAmount AS VARCHAR(20))
            FROM OpeningBalanceDetail obd
            WHERE obd.memberId = em.MemberId
            ORDER BY obd.facilityId
            FOR XML PATH(''), TYPE
        ).value('.', 'NVARCHAR(MAX)'), 1, 2, '')               AS [Opeining Balance],

        CAST(NULL AS VARCHAR(50))                              AS [Payment],

        STUFF((
            SELECT CHAR(13) + CHAR(10)
                   + rfd.FacilityName + '='
                   + CAST(rfd.CustomizeRate AS VARCHAR(20))
            FROM RecurringFacilityDetail rfd
            WHERE rfd.MemberId = em.MemberId
            ORDER BY rfd.FacilityName
            FOR XML PATH(''), TYPE
        ).value('.', 'NVARCHAR(MAX)'), 1, 2, '')               AS [Available Facilities],

        'total opening amount=' + CAST(ISNULL(ob.OpeningBalanceMain, 0) AS VARCHAR(20))
            + CHAR(13) + CHAR(10)
            + 'total bill=' + CAST((
                    ISNULL(rf.RecurringAmount, 0)
                    + ISNULL(inv.InvoiceAmount, 0)
                    + ISNULL(att.AttendanceAmount, 0)
                    - ISNULL(cr.CreditAmount, 0)
                ) AS VARCHAR(20))
            + CHAR(13) + CHAR(10)
            + 'total payed=0'
            + CHAR(13) + CHAR(10)
            + 'total Food=' + CAST(ISNULL(fc.FoodAmount, 0) AS VARCHAR(20))
            + CHAR(13) + CHAR(10)
            + 'Grand total=' + REPLACE(CONVERT(VARCHAR(20),
                CAST((
                    ISNULL(ob.OpeningBalanceMain, 0)
                    + (ISNULL(rf.RecurringAmount, 0)
                       + ISNULL(inv.InvoiceAmount, 0)
                       + ISNULL(att.AttendanceAmount, 0)
                       - ISNULL(cr.CreditAmount, 0))
                    + ISNULL(fc.FoodAmount, 0)
                ) AS MONEY), 1), '.00', '')                    AS [Total Amount],

        (ISNULL(ob.OpeningBalanceMain, 0)
            + (ISNULL(rf.RecurringAmount, 0)
               + ISNULL(inv.InvoiceAmount, 0)
               + ISNULL(att.AttendanceAmount, 0)
               - ISNULL(cr.CreditAmount, 0))
            + ISNULL(fc.FoodAmount, 0))                        AS GrandTotalNumeric

    FROM EligibleMembers em
    LEFT JOIN FoodCharge          fc  ON fc.memberId  = em.MemberId
    LEFT JOIN OpeningBalance      ob  ON ob.memberId  = em.MemberId
    LEFT JOIN RecurringFacility   rf  ON rf.MemberId  = em.MemberId
    LEFT JOIN InvoiceFacility     inv ON inv.MemberId = em.MemberId
    LEFT JOIN CreditFacility      cr  ON cr.MemberId  = em.MemberId
    LEFT JOIN AttendanceFacility  att ON att.MemberId = em.MemberId;

END
GO

-- @backup dbo.sp_FinalBill_GenerateAndSave
GO
ALTER PROCEDURE dbo.sp_FinalBill_GenerateAndSave
    @BillingMonth   INT,
    @BillingYear    INT,
    @MemberType     VARCHAR(50),
    @BillDate       DATE,
    @DueDate        DATE = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF @DueDate IS NULL
        SET @DueDate = DATEADD(DAY, 10, @BillDate);

    DECLARE @FromDate DATE = DATEFROMPARTS(@BillingYear, @BillingMonth, 1);
    DECLARE @ToDate   DATE = EOMONTH(@FromDate);

    DECLARE @PrevMonth INT, @PrevYear INT;
    IF @BillingMonth = 1
    BEGIN
        SET @PrevMonth = 12;
        SET @PrevYear  = @BillingYear - 1;
    END
    ELSE
    BEGIN
        SET @PrevMonth = @BillingMonth - 1;
        SET @PrevYear  = @BillingYear;
    END

    DECLARE @FoodFacilityCode VARCHAR(50);
    SELECT TOP 1 @FoodFacilityCode = FacilityCode
    FROM dbo.system_settings;

    BEGIN TRY
        BEGIN TRANSACTION;

        ----------------------------------------------------------------
        -- 0) Clear staging table
        ----------------------------------------------------------------
        DELETE FROM dbo.tblBillingDetailsTemp;

        ----------------------------------------------------------------
        -- 1) Eligible members
        ----------------------------------------------------------------
        SELECT m.MemberId
        INTO #EligibleMembers
        FROM dbo.tblMembers m
        WHERE (m.MemberShipStatus = 1 OR m.MemberShipStatus = 5)
          AND m.StopBillGeneration = 0
          AND m.MemberType = @MemberType
          AND NOT EXISTS (
                SELECT 1
                FROM dbo.tblBillingMains b
                INNER JOIN dbo.tblMembers mm ON mm.MemberId = b.memberId
                WHERE b.memberId    = m.MemberId
                  AND mm.MemberType = @MemberType
                  AND b.billingMonth = @BillingMonth
                  AND b.billingYear  = @BillingYear
          );

        ----------------------------------------------------------------
        -- 2) Per-member totals
        ----------------------------------------------------------------
        ;WITH
        FoodCharge AS (
            SELECT memberId, SUM(foodAmount) AS FoodAmount
            FROM dbo.tblFood
            WHERE foodMonth = @BillingMonth AND foodYear = @BillingYear
            GROUP BY memberId
        ),
        OpeningBalance AS (
            SELECT b.memberId,
                   (b.totalBill - b.payment) AS OpeningAmount
            FROM dbo.tblBillingMains b
            WHERE b.billingMonth = @PrevMonth
              AND b.billingYear  = @PrevYear
              AND (
                  b.isbill = 1
                  OR ( b.isbill = 0
                       AND NOT EXISTS ( SELECT 1 FROM dbo.tblBillingMains fx
                                        WHERE fx.memberId = b.memberId
                                          AND fx.billingMonth = b.billingMonth
                                          AND fx.billingYear  = b.billingYear
                                          AND fx.isbill = 1 ) )
                )
        ),
        RecurringFacility AS (
            SELECT mf.MemberId, SUM(mf.CustomizeRate) AS RecurringAmount
            FROM dbo.tblMembersFacilities mf
            INNER JOIN dbo.tblFacilitySegmentMasters f
                    ON f.FacilityCode = mf.FacilityCode
            GROUP BY mf.MemberId
        ),
        InvoiceFacility AS (
            SELECT im.MemberId, SUM(idt.Amount) AS InvoiceAmount
            FROM dbo.tblInvoiceMasters im
            INNER JOIN dbo.tblInvoiceDetails idt ON im.id = idt.InvoiceId
            INNER JOIN dbo.tblFacilitySegmentMasters f
                    ON f.FacilityCode = idt.FacilityCode
            WHERE im.IsDelete = 0
              AND im.InvoiceDate BETWEEN @FromDate AND @ToDate
            GROUP BY im.MemberId
        ),
        CreditFacility AS (
            SELECT cm.MemberId, SUM(cd.Amount) AS CreditAmount
            FROM dbo.tblCreditNoteMasters cm
            INNER JOIN dbo.tblCreditNoteDetails cd ON cm.id = cd.InvoiceId
            INNER JOIN dbo.tblFacilitySegmentMasters f
                    ON f.FacilityCode = cd.FacilityCode
            WHERE cm.InvoiceDate BETWEEN @FromDate AND @ToDate
            GROUP BY cm.MemberId
        ),
        AttendanceFacility AS (
            SELECT MemberId, SUM(FacilityRate) AS AttendanceAmount
            FROM (
                SELECT DISTINCT ma.MemberId, f.FacilityCode, f.FacilityRate
                FROM dbo.tblManualAttendance ma
                INNER JOIN dbo.tblFacilitySegmentMasters f
                        ON f.FacilityCode = ma.FacilityCode
                WHERE ma.AttendanceDate BETWEEN @FromDate AND @ToDate
            ) x
            GROUP BY MemberId
        )
        SELECT
            em.MemberId,
            ISNULL(ob.OpeningAmount, 0) AS OpeningAmount,
            0 AS PaymentAmount,
            (
                ISNULL(ob.OpeningAmount, 0)
              + ISNULL(rf.RecurringAmount, 0)
              + ISNULL(inv.InvoiceAmount, 0)
              + ISNULL(att.AttendanceAmount, 0)
              - ISNULL(cr.CreditAmount, 0)
              + ISNULL(fc.FoodAmount, 0)
            ) AS GrandTotal,
            ISNULL(fc.FoodAmount, 0) AS FoodAmount
        INTO #MemberTotals
        FROM #EligibleMembers em
        LEFT JOIN FoodCharge        fc  ON fc.memberId  = em.MemberId
        LEFT JOIN OpeningBalance     ob  ON ob.memberId  = em.MemberId
        LEFT JOIN RecurringFacility  rf  ON rf.MemberId  = em.MemberId
        LEFT JOIN InvoiceFacility    inv ON inv.MemberId = em.MemberId
        LEFT JOIN CreditFacility     cr  ON cr.MemberId  = em.MemberId
        LEFT JOIN AttendanceFacility att ON att.MemberId = em.MemberId;

        ----------------------------------------------------------------
        -- Opening balance per facility
        ----------------------------------------------------------------
        SELECT
            b.memberId,
            d.facilityId,
            SUM(d.opening_balance + d.amount - d.paid_amount) AS OpeningAmount
        INTO #OpeningBalanceDetail
        FROM dbo.tblBillingMains b
        INNER JOIN dbo.tblBillingDetails d ON b.id = d.billingId
        WHERE b.billingMonth = @PrevMonth
          AND b.billingYear  = @PrevYear
          AND (
                  b.isbill = 1
                  OR ( b.isbill = 0
                       AND NOT EXISTS ( SELECT 1 FROM dbo.tblBillingMains fx
                                        WHERE fx.memberId = b.memberId
                                          AND fx.billingMonth = b.billingMonth
                                          AND fx.billingYear  = b.billingYear
                                          AND fx.isbill = 1 ) )
                )
        GROUP BY b.memberId, d.facilityId;

        ----------------------------------------------------------------
        -- 3) Insert into tblBillingMains
        ----------------------------------------------------------------
        DECLARE @InsertedMains TABLE (BillingId INT, MemberId VARCHAR(50));

        INSERT INTO dbo.tblBillingMains
            (billingDate, billingMonth, billingYear, memberId,
             openingBalance, payment, totalBill, GST, balance,
             remarks, created_by, duedate, isPaid, isPost)
        OUTPUT inserted.id, inserted.memberId
            INTO @InsertedMains (BillingId, MemberId)
        SELECT
            @BillDate,
            @BillingMonth,
            @BillingYear,
            mt.MemberId,
            mt.OpeningAmount,
            0,
            mt.GrandTotal,
            0,
            0,
            NULL,
            NULL,
            @DueDate,
            0,
            0
        FROM #MemberTotals mt;

        ----------------------------------------------------------------
        -- 4a) Food row
        ----------------------------------------------------------------
        INSERT INTO dbo.tblBillingDetailsTemp
            (billingId, facilityId, facilityRate, quantity, amount,
             created_by, paid_amount, opening_balance)
        SELECT
            im.BillingId,
            @FoodFacilityCode,
            mt.FoodAmount,
            1,
            mt.FoodAmount,
            NULL,
            0,
            0
        FROM @InsertedMains im
        INNER JOIN #MemberTotals mt ON mt.MemberId = im.MemberId;

        ----------------------------------------------------------------
        -- 4b) Opening balance carry-forward rows
        ----------------------------------------------------------------
        INSERT INTO dbo.tblBillingDetailsTemp
            (billingId, facilityId, facilityRate, quantity, amount,
             created_by, paid_amount, opening_balance)
        SELECT
            im.BillingId,
            obd.facilityId,
            obd.OpeningAmount,
            0,
            0,
            NULL,
            0,
            obd.OpeningAmount
        FROM #OpeningBalanceDetail obd
        INNER JOIN @InsertedMains im ON im.MemberId = obd.memberId;

        ----------------------------------------------------------------
        -- 4c) Recurring facility charges
        ----------------------------------------------------------------
        INSERT INTO dbo.tblBillingDetailsTemp
            (billingId, facilityId, facilityRate, quantity, amount,
             created_by, paid_amount, opening_balance)
        SELECT
            im.BillingId,
            mf.FacilityCode,
            mf.CustomizeRate,
            1,
            mf.CustomizeRate,
            NULL,
            0,
            0
        FROM dbo.tblMembersFacilities mf
        INNER JOIN dbo.tblFacilitySegmentMasters f
                ON f.FacilityCode = mf.FacilityCode
        INNER JOIN @InsertedMains im ON im.MemberId = mf.MemberId;

        ----------------------------------------------------------------
        -- 4d) Invoice facility charges
        ----------------------------------------------------------------
        INSERT INTO dbo.tblBillingDetailsTemp
            (billingId, facilityId, facilityRate, quantity, amount,
             created_by, paid_amount, opening_balance)
        SELECT
            im.BillingId,
            idt.FacilityCode,
            idt.Amount,
            1,
            idt.Amount,
            NULL,
            0,
            0
        FROM dbo.tblInvoiceMasters imst
        INNER JOIN dbo.tblInvoiceDetails idt
                ON imst.id = idt.InvoiceId
        INNER JOIN dbo.tblFacilitySegmentMasters f
                ON f.FacilityCode = idt.FacilityCode
        INNER JOIN @InsertedMains im ON im.MemberId = imst.MemberId
        WHERE imst.IsDelete = 0
          AND imst.InvoiceDate BETWEEN @FromDate AND @ToDate;

        ----------------------------------------------------------------
        -- 4e) Attendance-based facility charges
        ----------------------------------------------------------------
        INSERT INTO dbo.tblBillingDetailsTemp
            (billingId, facilityId, facilityRate, quantity, amount,
             created_by, paid_amount, opening_balance)
        SELECT
            im.BillingId,
            x.FacilityCode,
            x.FacilityRate,
            1,
            x.FacilityRate,
            NULL,
            0,
            0
        FROM (
            SELECT DISTINCT ma.MemberId, f.FacilityCode, f.FacilityRate
            FROM dbo.tblManualAttendance ma
            INNER JOIN dbo.tblFacilitySegmentMasters f
                    ON f.FacilityCode = ma.FacilityCode
            WHERE ma.AttendanceDate BETWEEN @FromDate AND @ToDate
        ) x
        INNER JOIN @InsertedMains im ON im.MemberId = x.MemberId;

        ----------------------------------------------------------------
        -- 4f) Credit note charges (negative)
        ----------------------------------------------------------------
        INSERT INTO dbo.tblBillingDetailsTemp
            (billingId, facilityId, facilityRate, quantity, amount,
             created_by, paid_amount, opening_balance)
        SELECT
            im.BillingId,
            cd.FacilityCode,
            -cd.Amount,
            1,
            -cd.Amount,
            NULL,
            0,
            0
        FROM dbo.tblCreditNoteMasters cm
        INNER JOIN dbo.tblCreditNoteDetails cd ON cm.id = cd.InvoiceId
        INNER JOIN dbo.tblFacilitySegmentMasters f
                ON f.FacilityCode = cd.FacilityCode
        INNER JOIN @InsertedMains im ON im.MemberId = cm.MemberId
        WHERE cm.InvoiceDate BETWEEN @FromDate AND @ToDate;

        ----------------------------------------------------------------
        -- 5) Aggregate staging to final
        ----------------------------------------------------------------
        INSERT INTO dbo.tblBillingDetails
            (billingId, facilityId, facilityRate, quantity, amount,
             created_by, paid_amount, opening_balance)
        SELECT
            billingId,
            facilityId,
            MAX(facilityRate)    AS Rate,
            SUM(quantity)        AS Qty,
            SUM(amount)          AS Amount,
            NULL                 AS created_by,
            SUM(paid_amount)     AS Paid,
            SUM(opening_balance) AS OpeningBal
        FROM dbo.tblBillingDetailsTemp
        GROUP BY billingId, facilityId;

        ----------------------------------------------------------------
        -- Cleanup
        ----------------------------------------------------------------
        DROP TABLE #EligibleMembers;
        DROP TABLE #MemberTotals;
        DROP TABLE #OpeningBalanceDetail;

        COMMIT TRANSACTION;

        SELECT COUNT(*) AS MembersBilled FROM @InsertedMains;

    END TRY
    BEGIN CATCH
        IF XACT_STATE() <> 0
            ROLLBACK TRANSACTION;

        IF OBJECT_ID('tempdb..#EligibleMembers')     IS NOT NULL DROP TABLE #EligibleMembers;
        IF OBJECT_ID('tempdb..#MemberTotals')        IS NOT NULL DROP TABLE #MemberTotals;
        IF OBJECT_ID('tempdb..#OpeningBalanceDetail') IS NOT NULL DROP TABLE #OpeningBalanceDetail;

        DECLARE @ErrMsg      NVARCHAR(4000) = ERROR_MESSAGE();
        DECLARE @ErrSeverity INT            = ERROR_SEVERITY();
        DECLARE @ErrState    INT            = ERROR_STATE();
        RAISERROR(@ErrMsg, @ErrSeverity, @ErrState);
    END CATCH
END
GO

-- @backup dbo.sp_FinalBill_GenerateAndSave_SingleMember
GO
ALTER PROCEDURE dbo.sp_FinalBill_GenerateAndSave_SingleMember
    @MemberId       VARCHAR(50),
    @BillingMonth   INT,
    @BillingYear    INT,
    @BillDate       DATE,
    @DueDate        DATE = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF @DueDate IS NULL
        SET @DueDate = DATEADD(DAY, 10, @BillDate);

    DECLARE @FromDate DATE = DATEFROMPARTS(@BillingYear, @BillingMonth, 1);
    DECLARE @ToDate   DATE = EOMONTH(@FromDate);

    DECLARE @PrevMonth INT, @PrevYear INT;
    IF @BillingMonth = 1
    BEGIN
        SET @PrevMonth = 12;
        SET @PrevYear  = @BillingYear - 1;
    END
    ELSE
    BEGIN
        SET @PrevMonth = @BillingMonth - 1;
        SET @PrevYear  = @BillingYear;
    END

    DECLARE @FoodFacilityCode VARCHAR(50);
    SELECT TOP 1 @FoodFacilityCode = FacilityCode
    FROM dbo.system_settings;

    BEGIN TRY
        BEGIN TRANSACTION;

        ----------------------------------------------------------------
        -- 1) Eligible Member Check
        ----------------------------------------------------------------
        SELECT m.MemberId, m.FullName
        INTO #EligibleMembers
        FROM dbo.tblMembers m
        WHERE m.MemberId = @MemberId
          AND (m.MemberShipStatus = 1 OR m.MemberShipStatus = 5)
          AND m.StopBillGeneration = 0
          AND NOT EXISTS (
                SELECT 1
                FROM dbo.tblBillingMains b
                WHERE b.memberId    = m.MemberId
                  AND b.billingMonth = @BillingMonth
                  AND b.billingYear  = @BillingYear
          );

        -- If member is not eligible or already billed, exit cleanly
        IF NOT EXISTS (SELECT 1 FROM #EligibleMembers)
        BEGIN
            COMMIT TRANSACTION;
            DROP TABLE #EligibleMembers;
            SELECT 0 AS MembersBilled;
            RETURN;
        END

        ----------------------------------------------------------------
        -- 2) Per-member totals
        ----------------------------------------------------------------
        ;WITH
        FoodCharge AS (
            SELECT memberId, SUM(foodAmount) AS FoodAmount
            FROM dbo.tblFood
            WHERE memberId  = @MemberId
              AND foodMonth = @BillingMonth
              AND foodYear  = @BillingYear
            GROUP BY memberId
        ),
        OpeningBalance AS (
            SELECT b.memberId,
                   (b.totalBill - b.payment) AS OpeningAmount
            FROM dbo.tblBillingMains b
            WHERE b.memberId     = @MemberId
              AND b.billingMonth = @PrevMonth
              AND b.billingYear  = @PrevYear
              AND (
                  b.isbill = 1
                  OR ( b.isbill = 0
                       AND NOT EXISTS ( SELECT 1 FROM dbo.tblBillingMains fx
                                        WHERE fx.memberId = b.memberId
                                          AND fx.billingMonth = b.billingMonth
                                          AND fx.billingYear  = b.billingYear
                                          AND fx.isbill = 1 ) )
                )
        ),
        RecurringFacility AS (
            SELECT mf.MemberId, SUM(mf.CustomizeRate) AS RecurringAmount
            FROM dbo.tblMembersFacilities mf
            INNER JOIN dbo.tblFacilitySegmentMasters f
                    ON f.FacilityCode = mf.FacilityCode
            WHERE mf.MemberId = @MemberId
            GROUP BY mf.MemberId
        ),
        InvoiceFacility AS (
            SELECT im.MemberId, SUM(idt.Amount) AS InvoiceAmount
            FROM dbo.tblInvoiceMasters im
            INNER JOIN dbo.tblInvoiceDetails idt ON im.id = idt.InvoiceId
            INNER JOIN dbo.tblFacilitySegmentMasters f
                    ON f.FacilityCode = idt.FacilityCode
            WHERE im.MemberId = @MemberId
              AND im.IsDelete = 0
              AND im.InvoiceDate BETWEEN @FromDate AND @ToDate
            GROUP BY im.MemberId
        ),
        CreditFacility AS (
            SELECT cm.MemberId, SUM(cd.Amount) AS CreditAmount
            FROM dbo.tblCreditNoteMasters cm
            INNER JOIN dbo.tblCreditNoteDetails cd ON cm.id = cd.InvoiceId
            INNER JOIN dbo.tblFacilitySegmentMasters f
                    ON f.FacilityCode = cd.FacilityCode
            WHERE cm.MemberId = @MemberId
              AND cm.InvoiceDate BETWEEN @FromDate AND @ToDate
            GROUP BY cm.MemberId
        ),
        AttendanceFacility AS (
            SELECT MemberId, SUM(FacilityRate) AS AttendanceAmount
            FROM (
                SELECT DISTINCT ma.MemberId, f.FacilityCode, f.FacilityRate
                FROM dbo.tblManualAttendance ma
                INNER JOIN dbo.tblFacilitySegmentMasters f
                        ON f.FacilityCode = ma.FacilityCode
                WHERE ma.MemberId = @MemberId
                  AND ma.AttendanceDate BETWEEN @FromDate AND @ToDate
            ) x
            GROUP BY MemberId
        )
        SELECT
            em.MemberId,
            ISNULL(ob.OpeningAmount, 0) AS OpeningAmount,
            0 AS PaymentAmount,
            (
                ISNULL(ob.OpeningAmount, 0)
              + ISNULL(rf.RecurringAmount, 0)
              + ISNULL(inv.InvoiceAmount, 0)
              + ISNULL(att.AttendanceAmount, 0)
              - ISNULL(cr.CreditAmount, 0)
              + ISNULL(fc.FoodAmount, 0)
            ) AS GrandTotal,
            ISNULL(fc.FoodAmount, 0) AS FoodAmount
        INTO #MemberTotals
        FROM #EligibleMembers em
        LEFT JOIN FoodCharge        fc  ON fc.memberId  = em.MemberId
        LEFT JOIN OpeningBalance     ob  ON ob.memberId  = em.MemberId
        LEFT JOIN RecurringFacility  rf  ON rf.MemberId  = em.MemberId
        LEFT JOIN InvoiceFacility    inv ON inv.MemberId = em.MemberId
        LEFT JOIN CreditFacility     cr  ON cr.MemberId  = em.MemberId
        LEFT JOIN AttendanceFacility att ON att.MemberId = em.MemberId;

        ----------------------------------------------------------------
        -- Opening balance per facility
        ----------------------------------------------------------------
        SELECT
            b.memberId,
            d.facilityId,
            SUM(d.opening_balance + d.amount - d.paid_amount) AS OpeningAmount
        INTO #OpeningBalanceDetail
        FROM dbo.tblBillingMains b
        INNER JOIN dbo.tblBillingDetails d ON b.id = d.billingId
        WHERE b.memberId     = @MemberId
          AND b.billingMonth = @PrevMonth
          AND b.billingYear  = @PrevYear
          AND (
                  b.isbill = 1
                  OR ( b.isbill = 0
                       AND NOT EXISTS ( SELECT 1 FROM dbo.tblBillingMains fx
                                        WHERE fx.memberId = b.memberId
                                          AND fx.billingMonth = b.billingMonth
                                          AND fx.billingYear  = b.billingYear
                                          AND fx.isbill = 1 ) )
                )
        GROUP BY b.memberId, d.facilityId;

        ----------------------------------------------------------------
        -- 3) Insert into tblBillingMains
        ----------------------------------------------------------------
        DECLARE @InsertedMains TABLE (BillingId INT, MemberId VARCHAR(50));

        INSERT INTO dbo.tblBillingMains
            (billingDate, billingMonth, billingYear, memberId,
             openingBalance, payment, totalBill, GST, balance,
             remarks, created_by, duedate, isPaid, isPost)
        OUTPUT inserted.id, inserted.memberId
            INTO @InsertedMains (BillingId, MemberId)
        SELECT
            @BillDate,
            @BillingMonth,
            @BillingYear,
            mt.MemberId,
            mt.OpeningAmount,
            0,
            mt.GrandTotal,
            0,
            0,
            NULL,
            NULL,
            @DueDate,
            0,
            0
        FROM #MemberTotals mt;

        DECLARE @NewBillingId INT;
        SELECT TOP 1 @NewBillingId = BillingId FROM @InsertedMains;

        ----------------------------------------------------------------
        -- 4a) Food row
        ----------------------------------------------------------------
        INSERT INTO dbo.tblBillingDetailsTemp
            (billingId, facilityId, facilityRate, quantity, amount,
             created_by, paid_amount, opening_balance)
        SELECT
            im.BillingId,
            @FoodFacilityCode,
            mt.FoodAmount,
            1,
            mt.FoodAmount,
            NULL,
            0,
            0
        FROM @InsertedMains im
        INNER JOIN #MemberTotals mt ON mt.MemberId = im.MemberId
        WHERE mt.FoodAmount > 0;

        ----------------------------------------------------------------
        -- 4b) Opening balance carry-forward rows
        ----------------------------------------------------------------
        INSERT INTO dbo.tblBillingDetailsTemp
            (billingId, facilityId, facilityRate, quantity, amount,
             created_by, paid_amount, opening_balance)
        SELECT
            im.BillingId,
            obd.facilityId,
            obd.OpeningAmount,
            0,
            0,
            NULL,
            0,
            obd.OpeningAmount
        FROM #OpeningBalanceDetail obd
        INNER JOIN @InsertedMains im ON im.MemberId = obd.memberId;

        ----------------------------------------------------------------
        -- 4c) Recurring facility charges
        ----------------------------------------------------------------
        INSERT INTO dbo.tblBillingDetailsTemp
            (billingId, facilityId, facilityRate, quantity, amount,
             created_by, paid_amount, opening_balance)
        SELECT
            im.BillingId,
            mf.FacilityCode,
            mf.CustomizeRate,
            1,
            mf.CustomizeRate,
            NULL,
            0,
            0
        FROM dbo.tblMembersFacilities mf
        INNER JOIN dbo.tblFacilitySegmentMasters f
                ON f.FacilityCode = mf.FacilityCode
        INNER JOIN @InsertedMains im ON im.MemberId = mf.MemberId;

        ----------------------------------------------------------------
        -- 4d) Invoice facility charges
        ----------------------------------------------------------------
        INSERT INTO dbo.tblBillingDetailsTemp
            (billingId, facilityId, facilityRate, quantity, amount,
             created_by, paid_amount, opening_balance)
        SELECT
            im.BillingId,
            idt.FacilityCode,
            idt.Amount,
            1,
            idt.Amount,
            NULL,
            0,
            0
        FROM dbo.tblInvoiceMasters imst
        INNER JOIN dbo.tblInvoiceDetails idt
                ON imst.id = idt.InvoiceId
        INNER JOIN dbo.tblFacilitySegmentMasters f
                ON f.FacilityCode = idt.FacilityCode
        INNER JOIN @InsertedMains im ON im.MemberId = imst.MemberId
        WHERE imst.IsDelete = 0
          AND imst.InvoiceDate BETWEEN @FromDate AND @ToDate;

        ----------------------------------------------------------------
        -- 4e) Attendance-based facility charges
        ----------------------------------------------------------------
        INSERT INTO dbo.tblBillingDetailsTemp
            (billingId, facilityId, facilityRate, quantity, amount,
             created_by, paid_amount, opening_balance)
        SELECT
            im.BillingId,
            x.FacilityCode,
            x.FacilityRate,
            1,
            x.FacilityRate,
            NULL,
            0,
            0
        FROM (
            SELECT DISTINCT ma.MemberId, f.FacilityCode, f.FacilityRate
            FROM dbo.tblManualAttendance ma
            INNER JOIN dbo.tblFacilitySegmentMasters f
                    ON f.FacilityCode = ma.FacilityCode
            WHERE ma.MemberId = @MemberId
              AND ma.AttendanceDate BETWEEN @FromDate AND @ToDate
        ) x
        INNER JOIN @InsertedMains im ON im.MemberId = x.MemberId;

        ----------------------------------------------------------------
        -- 4f) Credit note charges (negative)
        ----------------------------------------------------------------
        INSERT INTO dbo.tblBillingDetailsTemp
            (billingId, facilityId, facilityRate, quantity, amount,
             created_by, paid_amount, opening_balance)
        SELECT
            im.BillingId,
            cd.FacilityCode,
            -cd.Amount,
            1,
            -cd.Amount,
            NULL,
            0,
            0
        FROM dbo.tblCreditNoteMasters cm
        INNER JOIN dbo.tblCreditNoteDetails cd ON cm.id = cd.InvoiceId
        INNER JOIN dbo.tblFacilitySegmentMasters f
                ON f.FacilityCode = cd.FacilityCode
        INNER JOIN @InsertedMains im ON im.MemberId = cm.MemberId
        WHERE cm.InvoiceDate BETWEEN @FromDate AND @ToDate;

        ----------------------------------------------------------------
        -- 5) Aggregate staging to final tblBillingDetails
        ----------------------------------------------------------------
        INSERT INTO dbo.tblBillingDetails
            (billingId, facilityId, facilityRate, quantity, amount,
             created_by, paid_amount, opening_balance)
        SELECT
            billingId,
            facilityId,
            MAX(facilityRate)    AS Rate,
            SUM(quantity)        AS Qty,
            SUM(amount)          AS Amount,
            NULL                 AS created_by,
            SUM(paid_amount)     AS Paid,
            SUM(opening_balance) AS OpeningBal
        FROM dbo.tblBillingDetailsTemp
        WHERE billingId = @NewBillingId
        GROUP BY billingId, facilityId;

        ----------------------------------------------------------------
        -- Clean staging for this bill
        ----------------------------------------------------------------
        DELETE FROM dbo.tblBillingDetailsTemp WHERE billingId = @NewBillingId;

        COMMIT TRANSACTION;

        ----------------------------------------------------------------
        -- Return final single-bill result
        ----------------------------------------------------------------
        SELECT
            @NewBillingId                                          AS [BillingId],
            em.MemberId                                            AS [Member ID],
            em.FullName                                            AS [Member Name],
            mt.FoodAmount                                          AS [Food],
            CAST(mt.OpeningAmount AS VARCHAR(20))                  AS [Opeining Balance],
            '0'                                                    AS [Payment],
            CAST(mt.GrandTotal AS VARCHAR(20))                     AS [Total Amount],
            mt.GrandTotal                                          AS [GrandTotalNumeric],
            1                                                      AS [MembersBilled]
        FROM #EligibleMembers em
        INNER JOIN #MemberTotals mt ON mt.MemberId = em.MemberId;

        DROP TABLE #EligibleMembers;
        DROP TABLE #MemberTotals;
        DROP TABLE #OpeningBalanceDetail;

    END TRY
    BEGIN CATCH
        IF XACT_STATE() <> 0
            ROLLBACK TRANSACTION;

        IF OBJECT_ID('tempdb..#EligibleMembers')     IS NOT NULL DROP TABLE #EligibleMembers;
        IF OBJECT_ID('tempdb..#MemberTotals')        IS NOT NULL DROP TABLE #MemberTotals;
        IF OBJECT_ID('tempdb..#OpeningBalanceDetail') IS NOT NULL DROP TABLE #OpeningBalanceDetail;

        DECLARE @ErrMsg      NVARCHAR(4000) = ERROR_MESSAGE();
        DECLARE @ErrSeverity INT            = ERROR_SEVERITY();
        DECLARE @ErrState    INT            = ERROR_STATE();
        RAISERROR(@ErrMsg, @ErrSeverity, @ErrState);
    END CATCH
END
GO
