CREATE VIEW dbo.vwopeningdiff
AS
SELECT        d.billingId, m.billingMonth, m.billingYear, m.memberId, mem.FullName, SUM(d.amount) AS damount, SUM(d.paid_amount) AS paid, SUM(d.opening_balance) AS openingdetail, MAX(m.openingBalance) AS openingmain
FROM            dbo.tblBillingDetails AS d INNER JOIN
                         dbo.tblBillingMains AS m ON d.billingId = m.id INNER JOIN
                         dbo.tblMembers AS mem ON mem.MemberId = m.memberId
WHERE        (m.billingMonth = 4) AND (m.billingYear = 2026)
GROUP BY d.billingId, m.billingMonth, m.billingYear, m.memberId, mem.FullName
HAVING        (MAX(m.openingBalance) - SUM(d.opening_balance) <> 0)
