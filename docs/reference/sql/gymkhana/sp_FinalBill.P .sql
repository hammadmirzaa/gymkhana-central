
CREATE PROCEDURE [dbo].[sp_FinalBill]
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
                AND b.isbill = 1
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
          AND b.isbill = 1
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
