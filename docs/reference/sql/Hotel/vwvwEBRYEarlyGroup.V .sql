create view vwvwEBRYEarlyGroup as
select  sum(sale)as Sale,Department from vwDeparmentSaleyearly
group by Department
